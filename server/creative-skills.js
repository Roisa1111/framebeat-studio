import fs from 'node:fs/promises';

const skills = {
  intent: ['understand-intent', fs.readFile(new URL('../skills/understand-intent/SKILL.md', import.meta.url), 'utf8')],
  taste: ['visual-taste', fs.readFile(new URL('../skills/visual-taste/SKILL.md', import.meta.url), 'utf8')],
};

export async function creativeSkill(project, phase) {
  const [id, instructions] = skills[phase];
  if (project.generation) {
    const used = project.generation.creativeSkills ??= [];
    if (!used.includes(id)) used.push(id);
  }
  return '\n\n' + await instructions;
}
