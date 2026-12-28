import glob, numpy as np, pypdfium2 as pdfium
for f in sorted(glob.glob("C:/saida/*.pdf")):
    d = pdfium.PdfDocument(f)
    for n, pg in enumerate(d):
        a = np.asarray(pg.render(scale=2).to_pil().convert("L")) < 200
        mm = 25.4 / 144
        y, x = np.where(a)
        caixa = [round(v * mm) for v in (x.min(), y.min(), x.max(), y.max())] if len(x) else "EM BRANCO"
        print("PDF", f, "pagina", n + 1, "de", len(d), [round(v / 72 * 25.4) for v in pg.get_size()], "tinta(mm)", caixa, int(a.sum()))
