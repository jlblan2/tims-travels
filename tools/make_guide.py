#!/usr/bin/env python3
"""
Build the user's manual:

    python tools/shoot.py        (first, to refresh the screenshots; serve the folder on 8491)
    python tools/make_guide.py

Writes "Tims Travels Users Manual.docx" in the project folder, then uses LibreOffice (if installed)
to make the .doc and .pdf copies. Needs python-docx and Pillow. The helpers are those of
Sea-Swell-Surf's manual builder.
"""
import os
import re
import subprocess
import tempfile
from datetime import date

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, ".."))
SCREENS = os.path.join(HERE, "screens")
OUT = os.path.join(ROOT, "Tims Travels Users Manual.docx")
SOFFICE = r"C:\Program Files\LibreOffice\program\soffice.exe"

NAVY = RGBColor(0x0A, 0x2A, 0x4A)
TEAL = RGBColor(0x0E, 0x7C, 0x72)
GREY = RGBColor(0x55, 0x5F, 0x6B)
FONT = "Arial"

doc = Document()

# ── page and styles ──────────────────────────────────────────────────────────
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.5), Inches(11)
sec.left_margin = sec.right_margin = Inches(1)
sec.top_margin = sec.bottom_margin = Inches(0.9)


def style(name, size, bold=False, color=None, before=0, after=6, keep=False):
    s = doc.styles[name]
    s.font.name = FONT
    s.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    s.font.size = Pt(size)
    s.font.bold = bold
    s.font.italic = False
    if color is not None:
        s.font.color.rgb = color
    pf = s.paragraph_format
    pf.space_before, pf.space_after = Pt(before), Pt(after)
    pf.keep_with_next = keep
    return s


style("Normal", 11, after=6).paragraph_format.line_spacing = 1.12
style("Title", 28, bold=True, color=NAVY, after=4)
style("Subtitle", 14, color=TEAL, after=18)
style("Heading 1", 18, bold=True, color=NAVY, before=18, after=8, keep=True)
style("Heading 2", 14, bold=True, color=TEAL, before=14, after=6, keep=True)
style("Heading 3", 12, bold=True, color=NAVY, before=10, after=4, keep=True)
style("List Bullet", 11, after=3)
style("Caption", 9, color=GREY, after=10)


def para(text="", bold_lead=None, style_name=None, align=None, after=None, italic=False, color=None):
    p = doc.add_paragraph(style=style_name)
    if bold_lead:
        p.add_run(bold_lead).bold = True
    r = p.add_run(text)
    r.italic = italic
    if color is not None:
        r.font.color.rgb = color
    if align is not None:
        p.alignment = align
    if after is not None:
        p.paragraph_format.space_after = Pt(after)
    return p


_break = [False]


def h1(text):
    h = doc.add_heading(text, level=1)
    if _break[0]:   # start on a new page without an empty paragraph that can spill onto a page of its own
        h.paragraph_format.page_break_before = True
        _break[0] = False
    return h


def h2(text):
    return doc.add_heading(text, level=2)


def bullets(items):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        if isinstance(item, tuple):
            p.add_run(item[0]).bold = True
            p.add_run(item[1])
        else:
            p.add_run(item)


def steps(items):
    """Numbered steps, typed out so every list starts again at 1."""
    for i, item in enumerate(items, 1):
        p = doc.add_paragraph()
        pf = p.paragraph_format
        pf.left_indent, pf.first_line_indent = Inches(0.35), Inches(-0.3)
        pf.space_after = Pt(4)
        pf.tab_stops.add_tab_stop(Inches(0.35))
        p.add_run(f"{i}.").bold = True
        p.add_run("\t")
        if isinstance(item, tuple):
            p.add_run(item[0]).bold = True
            p.add_run(item[1])
        else:
            p.add_run(item)


def shade(cell, hex_fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_fill)
    tc_pr.append(shd)


def cell_margins(table, top=70, bottom=70, left=110, right=110):
    mar = OxmlElement("w:tblCellMar")
    for side, val in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), str(val))
        el.set(qn("w:type"), "dxa")
        mar.append(el)
    table._tbl.tblPr.append(mar)


def no_split(row):
    cant = OxmlElement("w:cantSplit")
    cant.set(qn("w:val"), "true")
    row._tr.get_or_add_trPr().append(cant)


def note(text, lead="Note: ", fill="FFF4D6"):
    """A shaded one-cell box for warnings and tips."""
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.style = "Table Grid"
    cell_margins(t, 90, 90, 140, 140)
    c = t.rows[0].cells[0]
    c.width = Inches(6.5)
    fix_widths(t, [6.5])
    shade(c, fill)
    p = c.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    p.add_run(lead).bold = True
    p.add_run(text)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def warning(text, lead="Warning: "):
    note(text, lead, fill="F8D7D3")


def fix_widths(t, widths):
    """Column widths that LibreOffice honours too: the table grid, a fixed layout and the
    total table width, not only each cell's width."""
    for i, w in enumerate(widths):
        t.columns[i].width = Inches(w)
    grid = t._tbl.tblGrid
    for i, gc in enumerate(grid.findall(qn("w:gridCol"))):
        gc.set(qn("w:w"), str(int(widths[i] * 1440)))
    pr = t._tbl.tblPr
    lay = OxmlElement("w:tblLayout")
    lay.set(qn("w:type"), "fixed")
    pr.append(lay)
    tw = pr.find(qn("w:tblW"))
    if tw is None:
        tw = OxmlElement("w:tblW")
        pr.append(tw)
    tw.set(qn("w:w"), str(int(sum(widths) * 1440)))
    tw.set(qn("w:type"), "dxa")


def table(headers, rows, widths, fills=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False
    cell_margins(t)
    for i, text in enumerate(headers):
        c = t.rows[0].cells[i]
        c.width = Inches(widths[i])
        shade(c, "0A2A4A")
        p = c.paragraphs[0]
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        r.bold = True
        r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
    for n, row in enumerate(rows):
        new_row = t.add_row()
        no_split(new_row)
        cells = new_row.cells
        for i, text in enumerate(row):
            cells[i].width = Inches(widths[i])
            if fills and fills[n] and i == 0:
                shade(cells[i], fills[n])
            elif n % 2:
                shade(cells[i], "F1F5F9")
            p = cells[i].paragraphs[0]
            p.paragraph_format.space_after = Pt(0)
            r = p.add_run(text)
            if i == 0:
                r.bold = True
    hdr = OxmlElement("w:tblHeader")
    hdr.set(qn("w:val"), "true")
    t.rows[0]._tr.get_or_add_trPr().append(hdr)
    fix_widths(t, widths)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return t


def figure(name, caption, width=6.5, crop=None):
    """One screenshot, full width, caption underneath; crop = (left, top, right, bottom) px."""
    src = os.path.join(SCREENS, name + ".jpg")
    if crop:
        img = Image.open(src).crop(crop)
        src = os.path.join(SCREENS, f"_crop_{name}.jpg")
        img.save(src, quality=92)
    t = doc.add_table(rows=2, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    p = t.rows[0].cells[0].paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(2)
    p.paragraph_format.keep_with_next = True
    p.add_run().add_picture(src, width=Inches(width))
    cp = t.rows[1].cells[0].paragraphs[0]
    cp.style = doc.styles["Caption"]
    cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    cp.add_run(caption)
    for row in t.rows:
        no_split(row)


def page_break():
    """The next h1 starts a new page."""
    _break[0] = True


def add_field(paragraph, instr):
    run = paragraph.add_run()
    for kind, text in (("begin", None), (None, instr), ("end", None)):
        if kind:
            el = OxmlElement("w:fldChar")
            el.set(qn("w:fldCharType"), kind)
        else:
            el = OxmlElement("w:instrText")
            el.set(qn("xml:space"), "preserve")
            el.text = text
        run._r.append(el)
    return run


# footer: title on the left, page number on the right
fp = sec.footer.paragraphs[0]
fp.paragraph_format.tab_stops.add_tab_stop(Inches(6.5), alignment=2)
r = fp.add_run("Tim\u2019s Travels \u2013 User\u2019s Manual\tPage ")
r.font.size = Pt(9)
r.font.color.rgb = GREY
add_field(fp, "PAGE").font.size = Pt(9)



def phones(items, width=None):
    """Two or three phone screenshots side by side, each with its caption: [(name, caption), ...]."""
    items = list(items)
    width = width or (2.55 if len(items) <= 2 else 1.95)
    t = doc.add_table(rows=2, cols=len(items))
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, (name, caption) in enumerate(items):
        p = t.rows[0].cells[i].paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.keep_with_next = True
        p.add_run().add_picture(os.path.join(SCREENS, name + ".jpg"), width=Inches(width))
        cp = t.rows[1].cells[i].paragraphs[0]
        cp.style = doc.styles["Caption"]
        cp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cp.add_run(caption)
    for row in t.rows:
        no_split(row)
    fix_widths(t, [6.5 / len(items)] * len(items))
    doc.add_paragraph().paragraph_format.space_after = Pt(2)


def phone(name, caption, width=2.7):
    figure(name, caption, width=width)


URL = "https://jlblan2.github.io/tims-travels/"
VERSION = re.search(r"VERSION = '([^']+)'", open(os.path.join(ROOT, "js", "app.js"), encoding="utf-8").read()).group(1)
APP = "Tim’s Travels"

# ── title page ───────────────────────────────────────────────────────────────
for _ in range(2):
    doc.add_paragraph()
doc.add_paragraph(APP, style="Title")
doc.add_paragraph("User’s Manual for computers and phones", style="Subtitle")
para(f"Version {VERSION}. Manual dated {date.today().strftime('%B %d, %Y').replace(' 0', ' ')}", color=GREY)
para("Web address: " + URL)
para("")
para(f"{APP} finds the kinds of places you like to visit, such as historic sites, breweries, "
     "monuments, national and state parks, museums, covered bridges and waterfalls, in two ways:")
bullets([
    ("Near a place: ", "everything of your chosen kinds within a set distance of where you are, or "
     "of any town, address or spot on the map."),
    ("Along a trip: ", "the driving route from where you are (or any place) to where you are going, "
     "with everything of your chosen kinds within a set distance either side of the road, listed "
     "in the order you will come to it."),
])
para("You choose the kinds of places (the topics) and the search distances in Settings. Tap a place "
     "for its details, its website, and directions in Google Maps or Apple Maps.")
para(f"{APP} is one app for every device: iPhones, iPads, Android phones and tablets, and Windows, "
     "Mac and Linux computers. It runs in the web browser and can be installed like an ordinary app.")
para("")
warning("The places come from OpenStreetMap, a map made by volunteers. Places can be missing, closed, "
        "or out of date, and opening hours can be wrong. Check before you go. The route is a guide "
        "only: follow road signs and your own navigation, and never use the app while driving.")

page_break()

# ── contents ─────────────────────────────────────────────────────────────────
h1("Contents")
for line in [
    "1.  Installing Tim’s Travels",
    "2.  The screen at a glance",
    "3.  Choosing your topics and distances (Settings)",
    "4.  Finding places near you or near a place",
    "5.  Finding places along a trip",
    "6.  The list of places, and the topic buttons",
    "7.  A place’s details: directions, website and more",
    "8.  Tapping the map",
    "9.  The map: zooming, street, topo and satellite",
    "10. Using it with no signal",
    "11. Where the information comes from, and limits",
    "12. Troubleshooting",
]:
    para(line, after=2)

page_break()

# ── 1 ────────────────────────────────────────────────────────────────────────
h1("1.  Installing Tim’s Travels")
para("Tim’s Travels is a web app. It does not come from the App Store or Google Play. You open its "
     "web page once and install it, and from then on it opens from its own icon like any other app. "
     "Do this where you have a good internet connection. You can also simply use it in the browser "
     "without installing it.")
h2("iPhone or iPad")
steps([
    ("Open Safari ", "and go to " + URL),
    ("Tap the Share button ", "(the square with an arrow pointing up). On an iPhone it is at the "
     "bottom of the screen; on an iPad, at the top."),
    ("Tap “Add to Home Screen”. ", "If you do not see it, scroll to the bottom of the list, tap "
     "“Edit Actions…” and add it."),
    ("Tap “Add” ", "(top right), close Safari, and open Tim’s Travels from its new icon."),
])
h2("Android phone or tablet")
steps([
    ("Open Chrome ", "and go to " + URL),
    ("Tap the menu ", "(three dots, top right)."),
    ("Tap “Install app” or “Add to Home screen”, ", "then “Install”."),
    ("Open Tim’s Travels ", "from its icon on the Home screen or in the app drawer."),
])
para("Samsung Internet: tap the menu (three lines, bottom right), then “Add page to”, then "
     "“Home screen”.")
h2("Windows, Mac or Linux computer")
steps([
    ("Open Chrome or Microsoft Edge ", "and go to " + URL),
    ("Click the install icon ", "at the right-hand end of the address bar (a small screen with a "
     "down arrow), or open the browser menu and choose “Install Tim’s Travels” (Edge: Apps, "
     "Install this site as an app)."),
    ("Click “Install”. ", "Tim’s Travels opens in its own window and gets an entry in the Start "
     "menu, the Dock or the applications list."),
])
para("On a Mac with Safari (macOS Sonoma or later): File menu, “Add to Dock”. Firefox cannot "
     "install web apps, but Tim’s Travels works in a normal Firefox tab.")
h2("The first time you open it")
phones([("disclaimer", "The disclaimer, shown once."),
        ("first", "Ready to search.")])
bullets([
    ("Read the disclaimer and tap ", "“I understand and accept”. It is asked only once on each "
     "device. You can read it again from Settings."),
    ("Six topics are switched on to start with: ", "national parks, state parks, monuments, museums, "
     "breweries and historic sites. Change them in Settings (section 3)."),
    ("The first search near you asks for your location. ", "Allow it, or type a place instead."),
    ("On an iPhone, always open Tim’s Travels from its icon. ", "The icon and Safari keep separate "
     "settings."),
])
h2("Updates and removing it")
bullets([
    ("Updates ", "come by themselves: when Tim’s Travels is opened with an internet connection it "
     "picks up any new version. The version number is at the bottom of Settings."),
    ("To remove it: ", "iPhone, press and hold the icon, then Remove App, Delete App. Android, "
     "press and hold the icon, then Uninstall. Computer, open Tim’s Travels, then the three-dot "
     "menu in its title bar, Uninstall."),
])

page_break()

# ── 2 ────────────────────────────────────────────────────────────────────────
h1("2.  The screen at a glance")
phone("near", "A search around Asheville, North Carolina, with the six starting topics.", width=2.6)
table(["Part", "What it is for"], [
    ["📍 Near a place / 🚗 Along a trip", "Picks the kind of search (sections 4 and 5)."],
    ["⚙ button", "Settings: the topics, the search distances, miles or kilometres, the manual and "
                 "the disclaimer (section 3)."],
    ["Place (or From) box", "Where to search around, or where the trip starts. Leave it empty to "
                            "use where you are now. Type a town, an address, a landmark, or a "
                            "latitude and longitude."],
    ["◎ button", "Uses where you are now. In “Near a place” it searches at once."],
    ["To box and ⇅", "Trips only: where the trip goes. ⇅ swaps From and To."],
    ["Search / Stop", "Starts the search. While it runs the button reads Stop; tap it to stop and "
                      "keep what has been found so far."],
    ["Summary line", "Beside the button: the distance being searched, or, after a trip search, "
                     "the trip’s length, driving time and end points."],
    ["Map", "The search area (an orange circle) or the route (a blue line), with a coloured dot for "
            "each place. Tap a dot for its details; tap anywhere else for a menu (section 8)."],
    ["Results panel", "How many places were found, a button for each topic, and the list of places "
                      "(section 6). Tap its title bar to fold it away or bring it back."],
], [1.9, 4.6])
para("On a computer or tablet the results panel sits down the left side of the map instead of at "
     "the bottom:")
figure("desktop", "Tim’s Travels on a computer: a trip from Asheville, NC, to Gatlinburg, TN.", width=6.5)

page_break()

# ── 3 ────────────────────────────────────────────────────────────────────────
h1("3.  Choosing your topics and distances (Settings)")
para("Tap ⚙ (top right) to open Settings. Changes are saved at once. Tap × or outside the box to "
     "close it; if you changed the topics or a distance after a search, the search runs again with "
     "the new choices.")
phones([("settings", "Topics to look for."), ("settings-2", "Search distances and units.")])
h2("Topics to look for")
para("Tick every kind of place you want; “All” and “None” tick or clear them all. Each topic has "
     "its own colour on the map. The topics are:")
table(["Topic", "What it finds"], [
    ["🏞️ National parks & NPS sites", "National parks, and other places run by the National Park "
                                      "Service: battlefields, seashores, parkways, historic sites."],
    ["🌲 State parks", "State parks, state forests, state recreation areas and state historic sites."],
    ["🗽 Monuments & memorials", "Statues, monuments and memorials (not small plaques)."],
    ["🪧 Historical markers", "Roadside historical markers and plaques. There are many: switch this "
                              "on for short searches."],
    ["🗼 Lighthouses", "Lighthouses, named or not."],
    ["🌉 Covered bridges", "Covered bridges, using the bridge’s own name where it has one."],
    ["🖼️ Museums", "Museums of every kind."],
    ["🍺 Breweries", "Breweries and brewpubs."],
    ["🍷 Wineries", "Wineries and wine cellars."],
    ["🥃 Distilleries", "Distilleries."],
    ["💧 Waterfalls", "Named waterfalls."],
    ["🔭 Scenic viewpoints", "Named overlooks and viewpoints."],
    ["🦒 Zoos & aquariums", "Zoos, wildlife parks and aquariums."],
    ["🏖️ Beaches", "Named beaches."],
    ["⛺ Campgrounds & RV parks", "Campgrounds and RV parks."],
    ["⛳ Golf courses", "Golf courses."],
    ["ℹ️ Visitor centers", "Visitor centres and tourist information offices."],
    ["🅿️ Rest areas", "Highway rest areas and service plazas."],
    ["🎡 Attractions & theme parks", "Tourist attractions and theme parks."],
    ["🏛️ Historic sites", "Forts, battlefields, historic houses, ruins, old mills, ships and other "
                         "historic places."],
], [2.3, 4.2])
para("Only places with a name are listed, except lighthouses, covered bridges and rest areas, which "
     "are often unnamed. When a place fits two chosen topics it is listed once, under the topic "
     "nearer the top of this table (a lighthouse that is also historic shows as a lighthouse).")
h2("Search distance")
bullets([
    ("Around a place: ", "how far from the place to look, 1 to 100 miles (160 km). Starts at 10 miles."),
    ("Either side of the route: ", "how far off the road to look on a trip, half a mile to 25 miles "
     "(40 km). Starts at 5 miles."),
])
para("Bigger distances and more topics find more places but take longer, especially on long trips "
     "and in cities. A good start is 10 miles around a place and 2 to 5 miles either side of a route.")
h2("Units")
para("Miles or kilometres, for the distances, the list and the trip length.")
h2("About")
bullets([
    ("User’s manual (PDF): ", "opens this manual. It is kept on the device, so it opens with no signal."),
    ("Disclaimer: ", "shows the disclaimer again."),
    ("Version: ", "the version of Tim’s Travels you are running."),
])

page_break()

# ── 4 ────────────────────────────────────────────────────────────────────────
h1("4.  Finding places near you or near a place")
steps([
    ("Tap “📍 Near a place” ", "at the top."),
    ("Near you: ", "leave the Place box empty (it says “My location”) and tap Search, or just tap ◎. "
     "The first time, allow the app to use your location."),
    ("Near somewhere else: ", "type it in the Place box and tap Search (or press Enter). A town "
     "(“Asheville, NC”), an address, a landmark (“Biltmore Estate”), or a latitude and longitude "
     "(“35.595, -82.551”, or degrees and minutes such as 35 35.7 N 82 33.1 W) all work."),
])
para("The map shows the search area as an orange circle, with a dot for each place found. The "
     "list is sorted nearest first, and gives each place’s distance from the centre.")
phones([("near", "Around Asheville, NC: 10 miles, six topics."),
        ("popup", "Tap a place for its details.")])
note("Give the state with a town name (“Springfield, IL”): without it the search may pick a "
     "town of the same name somewhere else. The summary line shows which place was used.",
     lead="Tip: ", fill="E3F2FD")
para("For parks and other large areas the distance is to the nearest edge of the area, so a park "
     "you are already in shows “nearby (large area)” rather than a distance to its middle.")

# ── 5 ────────────────────────────────────────────────────────────────────────
h1("5.  Finding places along a trip")
steps([
    ("Tap “🚗 Along a trip” ", "at the top. A To box appears."),
    ("From: ", "leave it empty to start where you are, or type where the trip starts."),
    ("To: ", "type where the trip goes: a town, an address, a landmark, or a latitude and longitude."),
    ("Tap Search. ", "The app works out the driving route, draws it in blue, and then looks along it "
     "one stretch at a time. The list fills in as it goes, and the progress bar and the line under "
     "the title say which part it is on."),
])
phones([("trip-empty", "A trip: From and To."),
        ("trip", "Asheville to Gatlinburg: the route and the places along it.")])
bullets([
    ("The list is in trip order: ", "each place shows the mile (or km) of the trip where you reach "
     "it and how far it is off the road, e.g. “Mile 42 · 1.3 mi off”. “On route” means the road "
     "passes right by it; “route passes it” means the road goes through a park or other large area."),
    ("The summary line ", "gives the trip’s length, the driving time (without stops or traffic) and "
     "the two ends."),
    ("Long trips take longer. ", "A trip across a state takes a few seconds to a minute; a trip across "
     "the country can take several minutes. You can tap Stop at any time and keep what was found."),
    ("⇅ swaps From and To ", "for the trip home."),
    ("“Trip to here” ", "in a place’s details plans a trip from your From box (or where you are) to "
     "that place (section 7)."),
])
note("The route is the fastest driving route by the OSRM route service. It may not be the road you "
     "take: to search a different road, plan the trip in legs, using a town on your road as a To and "
     "then as the next From.", lead="Tip: ", fill="E3F2FD")

page_break()

# ── 6 ────────────────────────────────────────────────────────────────────────
h1("6.  The list of places, and the topic buttons")
phone("chips", "One topic button turned off: those places leave the map and the list.", width=2.6)
bullets([
    ("The title ", "says how many places were found, and how many are shown if some topics are "
     "turned off."),
    ("The topic buttons ", "under it show each topic found, with its colour and how many. Tap one to "
     "hide those places from the map and the list; tap it again to bring them back. This does not "
     "change your topics in Settings, and needs no new search."),
    ("Each line ", "shows the place’s topic icon, its name, its topic and town (when known), and its "
     "distance."),
    ("Tap a line ", "to go to that place on the map and see its details. On a phone the list folds "
     "away so you can see the map; tap the panel’s title bar to bring it back."),
    ("Long lists ", "show 250 places at a time: tap “Show more” at the bottom for the next 250."),
    ("Tap the title bar ", "to fold the whole panel away or bring it back."),
])

# ── 7 ────────────────────────────────────────────────────────────────────────
h1("7.  A place’s details: directions, website and more")
para("Tap a place in the list or its dot on the map. On a computer, pointing at a dot shows its "
     "name. The details box shows what OpenStreetMap knows about the place:")
figure("desk-popup", "A place’s details on a computer.", width=6.5)
table(["Item", "What it is"], [
    ["Name, topic and distance", "The distance is from the search centre, or the trip mile and how far "
                                 "off the road."],
    ["Description", "A short description or the inscription, when there is one."],
    ["📫 Address", "Street address, town and ZIP code, when known."],
    ["🕘 Hours", "Opening hours as entered in OpenStreetMap, e.g. “Mo-Sa 11:00-22:00”. Check "
                "them on the place’s website before you go."],
    ["📞 Phone", "Tap to call, on a phone."],
    ["Directions", "Opens Google Maps (the app, on a phone) with driving directions to the place."],
    ["Apple Maps", "The same in Apple Maps, on an iPhone, iPad or Mac."],
    ["Website", "The place’s own website, when known."],
    ["Wikipedia", "Its Wikipedia article, when there is one."],
    ["Trip to here", "Switches to “Along a trip” and searches the route from your From box (or where "
                     "you are) to this place."],
], [1.9, 4.6])
note("Directions and the other buttons open other apps and web sites, which get the place’s position "
     "only when you tap them. Tim’s Travels itself needs no account.", lead="Note: ", fill="E3F2FD")

page_break()

# ── 8 ────────────────────────────────────────────────────────────────────────
h1("8.  Tapping the map")
para("Tap or click anywhere on the map (away from a place’s dot) for a small menu:")
phone("tapmenu", "Tapping the map.", width=2.6)
table(["Choice", "What it does"], [
    ["📍 Search around here", "Searches around that spot with your “Around a place” distance."],
    ["🚗 Trip from here", "Makes that spot the start of a trip. If the To box is empty, type where the "
                         "trip goes and tap Search."],
    ["🏁 Trip to here", "Searches a trip from your From box (or where you are) to that spot."],
], [1.9, 4.6])
para("The menu also shows the spot’s latitude and longitude.")

# ── 9 ────────────────────────────────────────────────────────────────────────
h1("9.  The map: zooming, street, topo and satellite")
h2("Zooming and moving")
table(["To", "Phone or tablet", "Computer"], [
    ["Zoom in", "Spread two fingers, or double-tap", "Scroll wheel up, double-click, or the + button"],
    ["Zoom out", "Pinch two fingers", "Scroll wheel down, or the − button"],
    ["Move the map", "Drag with one finger", "Drag with the mouse"],
], [1.3, 2.6, 2.6])
para("The scale in the bottom-right corner shows distances in feet and miles and in metres and "
     "kilometres.")
h2("Street, topo or satellite")
para("The layers button (top right of the map, a stack of squares) picks the map. On a phone tap "
     "it and choose; on a computer just point at it. The app remembers your choice.")
phone("topo", "The topo map, with the layers choice open.", width=2.4)
bullets([
    ("Street: ", "roads, road names, towns and water (Esri World Street Map)."),
    ("Topo: ", "hills and terrain shading, trails and parks (Esri World Topo Map). Good in the "
     "mountains."),
    ("Satellite: ", "aerial and satellite pictures with place names on top (Esri World Imagery)."),
])

# ── 10 ───────────────────────────────────────────────────────────────────────
h1("10.  Using it with no signal")
bullets([
    ("The app itself is kept on the device ", "once it has been opened online, so it opens with no "
     "signal, and so does this manual."),
    ("Map pictures you have already looked at are kept ", "(up to a few thousand), so the map still "
     "shows areas you have viewed. Elsewhere it is grey until you are online."),
    ("Searches need a connection: ", "finding places, planning routes and looking up town names all "
     "use online services. Do your searches before you leave, or wherever you have signal."),
    ("Your settings and last search boxes ", "are remembered on the device."),
])

page_break()

# ── 11 ───────────────────────────────────────────────────────────────────────
h1("11.  Where the information comes from, and limits")
table(["Information", "Source"], [
    ["Places", "OpenStreetMap, © OpenStreetMap contributors, through the free Overpass services."],
    ["Routes", "OSRM (Open Source Routing Machine) on OpenStreetMap roads, through "
               "routing.openstreetmap.de or the OSRM demo server."],
    ["Towns and addresses you type", "OpenStreetMap through the Nominatim service, or the Photon "
                                     "service if Nominatim cannot be reached."],
    ["Maps", "Esri World Street Map, World Topo Map and World Imagery (Esri and its data providers)."],
    ["Your location", "Your device’s own GPS or location service. It is used only to search; it is "
                      "not stored or sent anywhere else."],
], [2.0, 4.5])
h2("Limits")
bullets([
    ("OpenStreetMap is made by volunteers. ", "Popular places are usually there, but small or new "
     "ones may be missing, closed places may still be listed, and how well an area is mapped varies "
     "from town to town."),
    ("Only places with a name are listed ", "(except lighthouses, covered bridges and rest areas). A "
     "place mapped without a name will not show."),
    ("Distances are straight-line distances, ", "not driving distances: a place 2 miles off the "
     "route may be farther by road, or across a river."),
    ("The route is the fastest by car, ", "without traffic, closures or ferries’ timetables. Use your "
     "own navigation for driving."),
    ("The places servers are free and shared. ", "At busy times a search may take a minute, and the app "
     "says when it is trying again."),
])

# ── 12 ───────────────────────────────────────────────────────────────────────
h1("12.  Troubleshooting")
table(["Problem", "What to do"], [
    ["“Choose at least one topic first”", "Open ⚙ Settings and tick at least one topic."],
    ["“Nothing of the chosen topics within …”", "Make the distance bigger, or tick more topics, in "
                                                 "⚙ Settings."],
    ["“Could not find …”", "Check the spelling and add the state, e.g. “Gatlinburg, TN”. Or tap the "
                           "map at the place you mean (section 8)."],
    ["The search used the wrong town", "Add the state or ZIP code. The summary line shows which "
                                       "place was used."],
    ["“Type where the trip goes in the To box”", "A trip needs a To. Type it, or tap “Near a place” "
                                                 "to search around one place."],
    ["“The places servers are busy; trying again”", "Wait: the app tries several servers, three times "
                                                     "each. If it still fails, try again in a few "
                                                     "minutes, or use a smaller distance or fewer topics."],
    ["The search takes a long time", "Long trips, big distances, cities and many topics (especially "
                                     "Historical markers) mean more places to fetch. Tap Stop to keep "
                                     "what has been found, or narrow the search."],
    ["No route was found", "The two places may not be joined by road (an island, or across the "
                           "sea). Check the To and From in the summary line."],
    ["“Location permission was refused”", "Allow location for the app. iPhone: Settings, Privacy & "
                                          "Security, Location Services, Safari Websites (or the "
                                          "browser), While Using. Android: long-press the icon, App "
                                          "info, Permissions, Location. Computer: the lock or "
                                          "settings icon left of the address bar, Location, Allow. "
                                          "Or type a place instead."],
    ["“Could not get your location”", "Turn on Location Services or GPS, go near a window, and try "
                                      "again; or type a place."],
    ["A place I know is not listed", "Check the right topic is ticked and the distance is big "
                                     "enough. If it is still missing, it may not be in OpenStreetMap, "
                                     "or not have a name there. Anyone can add it at openstreetmap.org."],
    ["A place is closed or the hours are wrong", "The listing is out of date. Check the place’s "
                                                 "website. You can correct it at openstreetmap.org."],
    ["The map is grey", "No connection, and you have not looked at that area before."],
    ["The app does not show a change you expected, or an old version number",
     "Open it with an internet connection, then close it fully and open it again; updates arrive "
     "when it is opened online."],
], [2.3, 4.2])
para("")
para("Copyright © 2026 N. Tesla, Inc. All rights reserved. The full disclaimer is shown the first "
     "time Tim’s Travels starts and can be read again from Settings.", color=GREY)

doc.core_properties.title = "Tim’s Travels – User’s Manual"
doc.core_properties.author = ""
doc.save(OUT)
print("wrote", OUT)

if os.path.exists(SOFFICE):
    # A profile of its own, so a LibreOffice that is open (or its locked profile) does not stall it.
    profile = "file:///" + os.path.join(tempfile.gettempdir(), "tims-lo").replace("\\", "/")
    for fmt in ("pdf", "doc:MS Word 97"):
        for attempt in (1, 2):   # a brand-new profile can fail its very first run
            done = subprocess.run([SOFFICE, f"-env:UserInstallation={profile}", "--headless", "--convert-to",
                                   fmt, "--outdir", ROOT, OUT], capture_output=True, timeout=600)
            if done.returncode == 0:
                break
        name = os.path.splitext(OUT)[0] + "." + fmt.split(":")[0]
        if done.returncode == 0:
            print("wrote", name)
        elif fmt == "pdf":
            done.check_returncode()
        else:   # LibreOffice cannot save this manual as an old-style .doc; the .docx and .pdf are enough
            print("skipped", name, "(LibreOffice could not save it)")
