export const model = process.env.XIU_MODEL || 'gpt-6.2-astra';
const endpoint = (process.env.XIU_BASE_URL || 'https://router-api.xiu.ai/v1').replace(/\/+$/, '') + '/responses';

async function streamText(response, onResponse) {
  let pending = '', text = '', finalText = '';
  const reader = response.body.pipeThrough(new TextDecoderStream());
  for await (const chunk of reader) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (payload === '[DONE]') continue;
      const event = JSON.parse(payload);
      if (event.type === 'response.output_text.delta') text += event.delta || '';
      if (event.type === 'response.output_text.done') finalText = event.text || finalText;
      if (event.type === 'response.completed') {
        onResponse?.(responseDetails(event.response));
        return outputText(event.response) || finalText || text;
      }
      if (event.type === 'response.failed' || event.type === 'response.incomplete' || event.type === 'error') {
        throw Error('模型未完成本次绘图，请重试');
      }
    }
  }
  return finalText || text;
}

const outputText = data => data?.output_text || data?.output?.flatMap(x => x.content ?? []).map(x => x.text ?? '').join('') || '';
const responseDetails = data => ({requestedModel: model, responseModel: data?.model, responseId: data?.id});

export function recordResponse(project, phase) {
  return details => { project.generation?.calls?.push({phase, ...details}); };
}

export async function direct(task, instructions = 'Return one valid JSON object without Markdown.',
  {timeout = 150000, stream = false, format = 'json', images = [], onResponse, signal} = {}) {
  if (!process.env.XIU_API_KEY) throw Error('请在服务端配置 XIU_API_KEY 后使用 AI 导演');
  const payload = JSON.stringify(task);
  const input = images.length ? [{role: 'user', content: [{type: 'input_text', text: payload},
    ...images.map(image_url => ({type: 'input_image', image_url}))]}] : payload;
  let response;
  try {
    const deadline = AbortSignal.timeout(timeout);
    response = await fetch(endpoint, {
      method: 'POST',
      signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      headers: {Authorization: 'Bearer ' + process.env.XIU_API_KEY, 'Content-Type': 'application/json'},
      body: JSON.stringify({model, instructions, input, store: false, ...(stream ? {stream: true} : {})}),
    });
  } catch (error) {
    if (error.cause?.code) console.error('Model connection:', error.cause.code);
    throw Error(error.name === 'TimeoutError' ? '模型响应超时，请重试' : '暂时无法连接模型服务，请重试');
  }
  if (!response.ok) {
    throw Error(response.status === 401 || response.status === 403
      ? '模型服务拒绝访问（' + response.status + '），请检查密钥及模型权限'
      : '模型服务请求失败（' + response.status + '），请重试');
  }
  let output;
  if (response.headers.get('content-type')?.includes('text/event-stream')) output = await streamText(response, onResponse);
  else {
    const data = await response.json();
    onResponse?.(responseDetails(data));
    output = outputText(data);
  }
  if (format === 'text') return output.trim();
  try {
    return JSON.parse(output.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g, ''));
  } catch {
    throw Error('模型未返回有效分镜，请重试');
  }
}
