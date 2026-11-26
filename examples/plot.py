"""Render the published figure from the WAV demo. Optional plotting dependencies are listed in the README."""
from pathlib import Path
import json
import subprocess

import pypdfium2 as pdfium
from reportlab.graphics import renderPDF
from reportlab.graphics.charts.lineplots import LinePlot
from reportlab.graphics.shapes import Circle, Drawing, Line, Rect, String
from reportlab.graphics.widgets.markers import makeMarker
from reportlab.lib.colors import HexColor, white


root = Path(__file__).resolve().parents[1]
demo = json.loads(subprocess.check_output(
    ["node", "examples/demo.mjs", "--frames"], cwd=root, text=True
))
frames = demo["frames"]
sequence = demo["sequence"]
end_time = sequence[-1]["until"]
ink, muted, teal, blue = map(HexColor, ("#162530", "#586874", "#007568", "#37639b"))
grid = HexColor("#d9e0e3")
drawing = Drawing(700, 360)
drawing.add(Rect(0, 0, 700, 360, fillColor=white, strokeColor=None))


def label(x, y, text, size=10, color=muted, font="Helvetica"):
    drawing.add(String(x, y, text, fontName=font, fontSize=size, fillColor=color))


def chart(y, height, data, lower, upper, ticks, show_time=False):
    plot = LinePlot()
    plot.x, plot.y, plot.width, plot.height = 58, y, 609, height
    plot.data = data
    plot.xValueAxis.valueMin, plot.xValueAxis.valueMax = 0, end_time
    plot.xValueAxis.valueSteps = [i * 0.4 for i in range(8)]
    plot.yValueAxis.valueMin, plot.yValueAxis.valueMax = lower, upper
    plot.yValueAxis.valueSteps = ticks
    for axis in (plot.xValueAxis, plot.yValueAxis):
        axis.strokeColor = grid
        axis.labels.fontName = "Helvetica"
        axis.labels.fontSize = 9
        axis.labels.fillColor = muted
    plot.xValueAxis.visibleLabels = show_time
    plot.yValueAxis.visibleGrid = True
    plot.yValueAxis.gridStrokeColor, plot.yValueAxis.gridStrokeWidth = grid, 0.5
    plot.gridFirst = True
    start = 0
    for part in sequence:
        if not part["hz"]:
            x = plot.x + plot.width * start / end_time
            width = plot.width * (part["until"] - start) / end_time
            drawing.add(Rect(x, y, width, height, fillColor=HexColor("#eef2f3"), strokeColor=None))
        start = part["until"]
    return plot


label(35, 326, "Pitch through a 400 ms pause", 23, ink, "Helvetica-Bold")
label(36, 306, "8 kHz mono   /   80 ms analysis window   /   40 ms hop", 10)
drawing.add(Line(394, 283, 413, 283, strokeColor=muted, strokeDashArray=[4, 2]))
label(420, 280, "Input frequency")
drawing.add(Circle(531, 283, 2.2, strokeColor=teal, fillColor=teal))
label(541, 280, "Estimated pitch")
label(36, 278, "PITCH  (Hz)", 9, ink, "Helvetica-Bold")

reference = []
start = 0
for part in sequence:
    if part["hz"]:
        reference.append([(start, part["hz"]), (part["until"], part["hz"])])
    start = part["until"]
points = [(f["timeMs"] / 1000, f["hz"]) for f in frames if f["hz"] is not None]
pitch = chart(161, 102, [*reference, points], 65, 480, [100, 200, 300, 400, 480])
for i in range(len(reference)):
    pitch.lines[i].strokeColor = muted
    pitch.lines[i].strokeWidth = 1
    pitch.lines[i].strokeDashArray = [4, 2]
dot = makeMarker("FilledCircle")
dot.size, dot.fillColor, dot.strokeColor = 3.5, teal, teal
pitch.lines[len(reference)].strokeColor = None
pitch.lines[len(reference)].symbol = dot
drawing.add(pitch)

label(36, 132, "CENTERED RMS AMPLITUDE", 9, ink, "Helvetica-Bold")
energy = chart(59, 61, [[(f["timeMs"] / 1000, f["rms"]) for f in frames]],
               0, 0.4, [0, 0.2, 0.4], show_time=True)
energy.lines[0].strokeColor, energy.lines[0].strokeWidth = blue, 1.7
drawing.add(energy)
label(586, 25, "Time (seconds)", 9)
label(36, 10, "Shading marks digital silence in the generated WAV.", 9)

output = root / "docs" / "contour.png"
output.parent.mkdir(exist_ok=True)
with pdfium.PdfDocument(renderPDF.drawToString(drawing)) as pdf:
    pdf[0].render(scale=2).to_pil().convert("RGB").save(output)
