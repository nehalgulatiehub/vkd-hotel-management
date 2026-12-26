type VoucherSection = {
  top: number;
  bottom: number;
  breaks: number[];
  lineBreaks: number[];
};

export function measureVoucherSections(container: HTMLElement, scale: number, pageHeight: number): VoucherSection[] {
  const origin = container.getBoundingClientRect().top;
  const pixel = (y: number) => Math.floor((y - origin) * scale);
  const range = document.createRange();

  return Array.from(container.querySelectorAll("[data-pdf-section]")).map((section) => {
    const bounds = section.getBoundingClientRect();
    const top = pixel(bounds.top);
    const bottom = Math.ceil((bounds.bottom - origin) * scale);
    if (bottom - top <= pageHeight) return { top, bottom, breaks: [], lineBreaks: [] };

    const breaks = Array.from(section.querySelectorAll("tr + tr, li + li, p + p"),
      (element) => pixel(element.getBoundingClientRect().top));
    const lineBreaks = Array.from(section.querySelectorAll("p, li, td")).flatMap((element) => {
      range.selectNodeContents(element);
      return Array.from(range.getClientRects(), (line) => pixel(line.top));
    });
    return {
      top,
      bottom,
      breaks: breaks.sort((a, b) => b - a),
      lineBreaks: lineBreaks.sort((a, b) => b - a),
    };
  });
}

export function voucherPageSlices(height: number, pageHeight: number, sections: VoucherSection[]) {
  const pages: { top: number; bottom: number }[] = [];
  for (let top = 0; top < height;) {
    let bottom = Math.min(top + pageHeight, height);
    const section = sections.find((block) => block.top < bottom && block.bottom > bottom);
    if (section) {
      if (section.top > top && section.bottom - section.top <= pageHeight) {
        bottom = section.top;
      } else {
        const inPage = (offset: number) => offset > top && offset <= bottom;
        bottom = section.breaks.find(inPage) ?? section.lineBreaks.find(inPage) ??
          (section.top > top ? section.top : bottom);
      }
    }
    pages.push({ top, bottom });
    top = bottom;
  }
  return pages;
}
