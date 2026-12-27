export function inspectLayout(selectors) {
  const issues = [], vw = innerWidth, vh = innerHeight;
  const ov = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw;
  if (ov > 2) issues.push(`文档水平溢出 ${ov}px`);

  // FIX 1: visibility was inverted — s.visibility !== 'visible' rejected visible elements
  // FIX 2: added ancestor opacity accumulation
  // FIX 3: added horizontal overflow:hidden clipping from ancestors
  const vis = el => {
    const s = getComputedStyle(el), r = el.getBoundingClientRect();
    if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse') return false;
    if (parseFloat(s.opacity) <= 0) return false;
    if (r.width <= 0 || r.height <= 0) return false;
    // ancestor opacity
    let a = 1, n = el.parentElement;
    while (n && n !== document.documentElement) {
      a *= parseFloat(getComputedStyle(n).opacity);
      if (a <= 0) return false;
      n = n.parentElement;
    }
    if (a <= 0) return false;
    // ancestor overflow:hidden horizontal clipping
    let l = r.left, rt = r.right, p = el.parentElement;
    while (p && p !== document.documentElement) {
      const ps = getComputedStyle(p);
      if (ps.overflow === 'hidden' || ps.overflowX === 'hidden') {
        const pr = p.getBoundingClientRect();
        l = Math.max(l, pr.left);
        rt = Math.min(rt, pr.right);
      }
      p = p.parentElement;
    }
    if (rt - l <= 0) return false;
    return true;
  };

  const parse = c => {
    const m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
  };

  const lum = c => {
    const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); };
    return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b);
  };

  const cr = (a, b) => {
    const l1 = lum(a), l2 = lum(b);
    return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
  };

  // FIX 4: solidBg now skips gradient backgrounds
  const solidBg = el => {
    let n = el;
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      if (cs.backgroundImage !== 'none') return null;
      const c = parse(cs.backgroundColor);
      if (c && c.a >= .9) return c;
      n = n.parentElement;
    }
    return null;
  };

  const fg = el => {
    const c = parse(getComputedStyle(el).color);
    return c && c.a >= .9 ? c : null;
  };

  // FIX 5: contrast only on headings / buttons
  const isTarget = el => {
    const tag = el.tagName;
    if (/^H[1-6]$/.test(tag)) return true;
    if (tag === 'BUTTON') return true;
    if (el.getAttribute('role') === 'button') return true;
    if (el.closest('button, [role="button"]')) return true;
    return false;
  };

  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (!el) { issues.push(`未找到元素: ${sel}`); continue; }
    if (!vis(el)) { issues.push(`元素不可见: ${sel}`); continue; }

    const r = el.getBoundingClientRect();
    if (r.left < -2 || r.right > vw + 2)
      issues.push(`元素水平溢出/裁剪: ${sel} 宽度${Math.round(r.width)}px`);

    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (cx >= 0 && cx < vw && cy >= 0 && cy < vh) {
      const top = document.elementFromPoint(cx, cy);
      if (top && top !== el && !el.contains(top) && !top.contains(el))
        issues.push(`元素被遮挡: ${sel}`);
    }

    if (isTarget(el)) {
      const bg = solidBg(el), fc = fg(el);
      if (bg && fc) {
        const s = getComputedStyle(el);
        const fs = parseFloat(s.fontSize);
        const fw = parseInt(s.fontWeight, 10) || 400;
        // FIX 6: bold threshold corrected to >= 700 (was >= 18.66 && fw >= 700,
        //        but WCAG large-text bold is >= 18.66px && >= 700 — that part was ok;
        //        the real fix is that parseInt(s.fontWeight) without radix could
        //        misparse named weights; now using radix 10)
        const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
        const ratio = cr(fc, bg), min = large ? 3 : 4.5;
        if (ratio < min) issues.push(`对比度不足: ${sel} 比值${ratio.toFixed(1)} 要求${min}`);
      }
    }
  }

  return { issues, width: vw, height: vh };
}
