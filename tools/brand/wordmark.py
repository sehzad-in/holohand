"""Outline the wordmark from Unbounded with HarfBuzz shaping (kerning kept), as an SVG path."""
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
import io

def outline(text, font_path, tracking=0.0, wght=None):
    ft = TTFont(font_path)
    buf = io.BytesIO(); ft.flavor = None; ft.save(buf); data = buf.getvalue()
    face = hb.Face(data); font = hb.Font(face)
    if wght is not None: font.set_variations({'wght': wght})
    upem = face.upem
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties()
    hb.shape(font, b, {'kern': True, 'liga': True})
    gs = ft.getGlyphSet(location={'wght': wght} if wght is not None and 'fvar' in ft else None)
    order = ft.getGlyphOrder()
    x = 0; d = ''; bp = BoundsPen(gs)
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        name = order[info.codepoint]
        pen = SVGPathPen(gs)
        tp = TransformPen(pen, (1, 0, 0, -1, x + pos.x_offset, 0))
        gs[name].draw(tp)
        gs[name].draw(TransformPen(bp, (1, 0, 0, -1, x + pos.x_offset, 0)))
        d += pen.getCommands()
        x += pos.x_advance + tracking * upem
    asc = ft['OS/2'].sCapHeight; xh = ft['OS/2'].sxHeight
    return d, x - tracking * upem, upem, asc, xh, bp.bounds
