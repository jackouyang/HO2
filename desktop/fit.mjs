import {consumer} from './consumer.mjs'
export function fit(bytes, hw) {
  const GIB = 1024 ** 3;
  const VRAM_RESERVE = 2 * GIB;
  const RAM_RESERVE = 4 * GIB;
  if (!Number.isSafeInteger(bytes) || bytes <= 0 || !hw || typeof hw !== "object" || !Number.isSafeInteger(hw.gpuFree) || hw.gpuFree < 0 || !Number.isSafeInteger(hw.ramFree) || hw.ramFree < 0 || !Number.isSafeInteger(hw.threads) || hw.threads < 1) {
    return { mode: "insufficient", context: 4096, threads: 1 };
  }
  const { gpuFree, ramFree, threads } = hw;
  const usableVram = Math.max(0, gpuFree - VRAM_RESERVE);
  const usableRam = Math.max(0, ramFree - RAM_RESERVE);
  const headroom = 0.8;
  let mode;
  if (bytes <= usableVram * headroom) {
    mode = "gpu";
  } else if (!usableVram && bytes <= usableRam * headroom) {
    mode = "cpu";
  } else if (usableVram > 0 && bytes <= (usableVram + usableRam) * headroom) {
    mode = "hybrid";
  } else {
    return { mode: "insufficient", context: 4096, threads: 1 };
  }
  const budget = mode === "gpu" ? usableVram : mode === "cpu" ? usableRam : usableVram + usableRam;
  const kvCache = bytes * 0.1;
  const totalBudget = budget * headroom;
  let context = 4096;
  if (bytes + kvCache * 4 <= totalBudget) context = 16384;
  else if (bytes + kvCache * 2 <= totalBudget) context = 8192;
  const limits=consumer(hw)
  if(limits.unified){
    // Never count unified DRAM twice. Leave room for macOS, the app and KV cache.
    const available=Math.min(hw.ramTotal||16*GIB,ramFree)-5*GIB
    mode=bytes<=8*GIB&&bytes*1.18<=available?'metal':'insufficient'
    context=4096
  }else if(limits.id!=='balanced')context=Math.min(context,limits.context)
  const capped = Math.min(Math.ceil(threads/2), limits.id==='balanced'?12:6);
  return { mode, context, threads: capped };
}
