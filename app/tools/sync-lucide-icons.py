"""Pin and convert the small set of official Lucide SVGs used by the Android UI."""
from pathlib import Path
from urllib.request import urlopen
import xml.etree.ElementTree as ET

VERSION = "1.81.0"
ICONS = ("plus", "list-checks", "x", "sliders-horizontal", "play", "folder-open", "list", "chevron-down", "archive", "pencil")
TARGET = Path(__file__).resolve().parents[1] / "app/src/main/res/drawable"


def number(element, key, default=0):
    return float(element.attrib.get(key, default))


def path(element):
    kind = element.tag.rsplit("}", 1)[-1]
    if kind == "path":
        return element.attrib["d"]
    if kind == "line":
        return f'M {number(element,"x1"):g},{number(element,"y1"):g} L {number(element,"x2"):g},{number(element,"y2"):g}'
    if kind in ("polyline", "polygon"):
        points = element.attrib["points"].replace(",", " ").split()
        pairs = [f"{points[i]},{points[i+1]}" for i in range(0, len(points), 2)]
        return "M " + " L ".join(pairs) + (" Z" if kind == "polygon" else "")
    if kind == "circle":
        x, y, r = number(element,"cx"), number(element,"cy"), number(element,"r")
        return f"M {x-r:g},{y:g} A {r:g},{r:g} 0 1,0 {x+r:g},{y:g} A {r:g},{r:g} 0 1,0 {x-r:g},{y:g} Z"
    if kind == "rect":
        x, y, w, h, r = (number(element,k) for k in ("x","y","width","height","rx"))
        if r:
            return (f"M {x+r:g},{y:g} H {x+w-r:g} Q {x+w:g},{y:g} {x+w:g},{y+r:g} "
                    f"V {y+h-r:g} Q {x+w:g},{y+h:g} {x+w-r:g},{y+h:g} "
                    f"H {x+r:g} Q {x:g},{y+h:g} {x:g},{y+h-r:g} "
                    f"V {y+r:g} Q {x:g},{y:g} {x+r:g},{y:g} Z")
        return f"M {x:g},{y:g} H {x+w:g} V {y+h:g} H {x:g} Z"
    raise ValueError(f"Unsupported SVG shape: {kind}")


for name in ICONS:
    url = f"https://raw.githubusercontent.com/lucide-icons/lucide/{VERSION}/icons/{name}.svg"
    source = ET.fromstring(urlopen(url, timeout=20).read())
    vector = ET.Element("vector", {
        "xmlns:android": "http://schemas.android.com/apk/res/android",
        "android:width": "24dp", "android:height": "24dp",
        "android:viewportWidth": "24", "android:viewportHeight": "24",
    })
    for shape in source:
        ET.SubElement(vector, "path", {
            "android:pathData": path(shape), "android:fillColor": "@android:color/transparent",
            "android:strokeColor": "#F5F5F3", "android:strokeWidth": "2",
            "android:strokeLineCap": "round", "android:strokeLineJoin": "round",
        })
    ET.indent(vector, space="    ")
    (TARGET / f"lucide_{name.replace('-', '_')}.xml").write_bytes(ET.tostring(vector, encoding="utf-8", xml_declaration=True))
    print(name)
