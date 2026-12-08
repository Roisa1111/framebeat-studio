"""Recognize vocals and preserve the model's timing for Framebeat lyrics."""

import json
import os
from pathlib import Path
import re
import sys
import wave

from huggingface_hub import snapshot_download
from huggingface_hub.errors import LocalEntryNotFoundError
import numpy as np


sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "vendor/music-mv/scripts"))
from srt2js import units

NONVOCAL = re.compile(r'^(?:zither\s+harp?|instrumental|music|纯音乐|前奏|间奏|尾奏|音乐)\W*$|'
                       r'^(?:作[曲词]|詞曲|词曲|编曲|編曲|演唱|歌手|制作人|Songwriter)\s*[:：]', re.I)


def cue(words):
    text = "".join(word["word"] for word in words).strip()
    times = []
    for word in words:
        count = len(units(word["word"]))
        start, end = word["start"], word["end"]
        for index in range(count):
            times.append([round(start + (end - start) * index / count, 3),
                          round(start + (end - start) * (index + 1) / count, 3)])
    result = {"start": round(words[0]["start"], 3), "end": round(words[-1]["end"], 3), "text": text,
              "lowConfidence": bool(sum(w.get("probability", 1) for w in words) / len(words) < 0.65)}
    if len(times) == len(units(text)):
        result["times"] = times
    return result


def collect_cues(segments, duration):
    cues = []
    for segment in segments:
        if segment.get("no_speech_prob", 0) > .8 and segment.get("avg_logprob", 0) < -1:
            continue
        words = []
        for word in segment.get("words", []):
            start = max(0, word["start"])
            end = min(duration, word["end"])
            if not word["word"].strip() or end <= start:
                continue
            if words and (start - words[-1]["end"] > .7 or len("".join(w["word"] for w in words)) > 32):
                cues.append(cue(words))
                words = []
            words.append({**word, "start": start, "end": end})
        if words:
            cues.append(cue(words))
        elif not segment.get("words") and segment["text"].strip():
            start, end = max(0, segment["start"]), min(duration, segment["end"])
            if start < end:
                cues.append({"start": round(start, 3), "end": round(end, 3), "text": segment["text"].strip(), "lowConfidence": True})
    cues = [row for row in cues if not NONVOCAL.search(row["text"])]
    if len(cues) == 1 and cues[0]["lowConfidence"] and cues[0]["end"] - cues[0]["start"] < .4:
        return []
    return sorted(cues, key=lambda row: (row["start"], row["end"]))


def model_path(model, workspace):
    folder = Path(model)
    if not folder.is_dir():
        try:
            folder = Path(snapshot_download(model, local_files_only=True))
        except LocalEntryNotFoundError:
            folder = Path(snapshot_download(model))
    if (folder / "model.safetensors").exists() and not (folder / "weights.safetensors").exists():
        compatible = workspace / "whisper-weights"
        compatible.mkdir(exist_ok=True)
        for source, target in (("config.json", "config.json"), ("model.safetensors", "weights.safetensors")):
            link = compatible / target
            if not link.exists():
                link.symlink_to((folder / source).resolve())
        return str(compatible)
    return str(folder)


def transcribe(waveform, model, language, **options):
    if not isinstance(model, str):
        segments, info = model.transcribe(waveform, task="transcribe", language=language,
                                          word_timestamps=True, condition_on_previous_text=False, **options)
        return {"language": info.language, "segments": [
            {"start": segment.start, "end": segment.end, "text": segment.text,
             "no_speech_prob": segment.no_speech_prob, "avg_logprob": segment.avg_logprob,
             "words": [{"word": word.word, "start": word.start, "end": word.end,
                        "probability": word.probability} for word in (segment.words or [])]}
            for segment in segments
        ]}
    import mlx_whisper
    return mlx_whisper.transcribe(waveform, path_or_hf_repo=model, task="transcribe", verbose=None,
                                  language=language, word_timestamps=True, condition_on_previous_text=False, **options)


def recover_opening(cues, waveform, model, language, duration):
    first = cues[0]["start"] if cues else duration
    if first < 26 or language != "zh":
        return cues
    start, finish = 6, min(duration, 36)
    result = transcribe(waveform[start * 16000:int(finish * 16000)], model, language)
    opening = []
    for row in collect_cues(result["segments"], finish - start):
        if row["start"] + start >= first or row["end"] + start > first + .45 or row["lowConfidence"] or not re.search(r'[\u3400-\u9fff]', row["text"]):
            continue
        row["start"], row["end"] = round(row["start"] + start, 3), round(min(first, row["end"] + start), 3)
        if "times" in row:
            row["times"] = [[round(min(first, t + start), 3) for t in pair] for pair in row["times"]]
        opening.append(row)
    return opening + cues


if __name__ == "__main__":
    audio_path, model, language = sys.argv[1:]
    if os.environ.get("FRAMEBEAT_WHISPER_BACKEND") == "faster-whisper":
        from faster_whisper import WhisperModel
        model = WhisperModel(model, device="cpu", compute_type="int8", cpu_threads=2)
    else:
        model = model_path(model, Path(audio_path).parent)
    with wave.open(audio_path, "rb") as recording:
        duration = recording.getnframes() / recording.getframerate()
        waveform = np.frombuffer(recording.readframes(recording.getnframes()), dtype="<i2").astype(np.float32) / 32768
    result = transcribe(waveform, model, None if language == "auto" else language,
                        hallucination_silence_threshold=2.0)
    detected = result.get("language")
    cues = collect_cues(result["segments"], duration)
    cues = recover_opening(cues, waveform, model, detected, duration)
    print(json.dumps({"language": detected, "cues": cues}, ensure_ascii=False))
