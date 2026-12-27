// Adapted from Q-set Studio chat-core.js (MIT). See licenses/Studio-LICENSE
async function readTextFile(file) { const historyLimit=65536;
  if (!/\.(txt|text|md|csv|tsv|log|jsonl?|xml|ya?ml)$/i.test(file.name) && file.type !== 'text/plain')
    throw new Error('请选择纯文本文件，例如 .txt、.md 或 .csv。');
  // Even UTF-16 ASCII with a BOM needs at least half its bytes in UTF-8.
  if (file.size > 2 * historyLimit + 2) throw new Error('附件上限为 64 KiB。');
  const started = Date.now();
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
    : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8';
  let text;
  try { text = new TextDecoder(encoding, {fatal:true}).decode(bytes); }
  catch { throw new Error('无法解码，请另存为 UTF-8 再试。'); }
  if (!text.trim() || /[\x00-\x08\x0e-\x1f]/.test(text)) throw new Error('请选择非空纯文本文件。');
  const readMs = Date.now() - started;
  if(new TextEncoder().encode(text).length>historyLimit)throw Error('附件上限为 64 KiB。')
  return {name:file.name,text,readMs};
}
