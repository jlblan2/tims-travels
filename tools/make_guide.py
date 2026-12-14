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
para("You choose the kinds of places (the topics) and the search distances in Settings, and you can "
     "make your own topics, or change and delete the built-in ones. Tap a place for its details, its "
     "website, and directions in Google Maps or Apple Maps.")
para("Tim’s Travels also keeps a diary of the places you have visited, with the date, time, type of "
     "place and your comments, and saves it to a file on your Windows PC, Mac or Linux computer.")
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
    "4.  Making your own topics (Edit topics)",
    "5.  Finding places near you or near a place",
    "6.  Finding places along a trip",
    "7.  The list of places, and the topic buttons",
    "8.  A place’s details: directions, website and more",
    "9.  Tapping the map",
    "10. Places visited",
    "11. Archiving your visits to a computer, and restoring them",
    "12. The map: zooming, street, topo and satellite",
    "13. Using it with no signal",
    "14. Where the information comes from, and limits",
    "15. Troubleshooting",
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
    ["📍 Near a place / 🚗 Along a trip", "Picks the kind of search (sections 5 and 6)."],
    ["📒 button", "Places visited: your diary of visits, and archiving it to a computer "
                  "(sections 10 and 11)."],
    ["⚙ button", "Settings: the topics, the search distances, miles or kilometres, the manual and "
                 "the disclaimer (section 3). Edit topics is in here too (section 4)."],
    ["Place (or From) box", "Where to search around, or where the trip starts. Leave it empty to "
                            "use where you are now. Type a town, an address, a landmark, or a "
                            "latitude and longitude."],
    ["◎ button", "Uses where you are now. In “Near a place” it searches at once."],
    ["To box and ⇅", "Trips only: where the trip goes. ⇅ swaps From and To (and turns the stops "
                     "round, for the trip home)."],
    ["＋ Add a stop", "Trips only: adds a Stop box for a place the trip goes through on the way. "
                     "✕ beside a stop removes it (section 6)."],
    ["Search / Stop", "Starts the search. While it runs the button reads Stop; tap it to stop and "
                      "keep what has been found so far."],
    ["Summary line", "Beside the button: the distance being searched, or, after a trip search, "
                     "the trip’s length, driving time and end points."],
    ["Map", "The search area (an orange circle) or the route (a blue line), with a coloured dot for "
            "each place. Tap a dot for its details; tap anywhere else for a menu (section 9)."],
    ["Results panel", "How many places were found, a button for each topic, and the list of places "
                      "(section 7). Tap its title bar to fold it away or bring it back."],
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
     "its own colour on the map. “✎ Edit topics…” lets you add your own topics and change, reorder "
     "or delete these (section 4). The built-in topics are:")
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
     "higher in the Edit topics list (a lighthouse that is also historic shows as a lighthouse).")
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
h1("4.  Making your own topics (Edit topics)")
para("The topics are kept in a small database on your device, so you can add your own kinds of "
     "places, such as bookstores, ice cream, antique shops or Civil War sites, and change or delete "
     "the built-in ones. Open ⚙ Settings and tap “✎ Edit topics…”.")
phones([("topics", "Edit topics: the list, in priority order."),
        ("topic-edit", "A new topic, tried around Asheville.")])
h2("The list")
bullets([
    ("Tap a topic ", "to change or delete it. Under each name is what it looks for."),
    ("▲ and ▼ ", "move a topic up or down. When a place fits two of your ticked topics, it is listed "
     "once, under the one higher in the list. Keep catch-all topics such as Historic sites at the bottom."),
    ("+ New topic ", "makes a topic of your own (below)."),
    ("Restore built-in topics ", "puts every built-in topic back as it came, undoing your changes and "
     "deletions. Topics you made yourself are kept."),
])
h2("Making a new topic")
steps([
    ("Tap “+ New topic”.", ""),
    ("Under “What to look for”, choose a kind of place ", "from the list: about a hundred common ones, "
     "in groups such as Food and drink, History, Nature and outdoors, Culture and fun, Shopping, and "
     "Travel and services. The topic takes its name; change the name if you like."),
    ("Add more kinds of place if you want ", "with “+ Add another kind of place”: a place matches the "
     "topic if it matches any one line. For example, a “Sweets” topic could have Ice cream and Bakeries."),
    ("Narrow it by name if you want: ", "type a word in “and the name contains…”. For example "
     "Battlefields with “Civil War”, or Restaurants with “Waffle House”. Upper and lower case do not "
     "matter. Choose “Any place, by its name only” to look for a name whatever the kind of place."),
    ("Choose an icon and a colour ", "for the list and the map (“Choose an icon…” shows a selection; "
     "you can also type any emoji)."),
    ("Tap “Try it around the middle of the map” ", "to check it: the app counts what it finds within "
     "your “Around a place” distance (up to 25 miles) of the middle of the map, and names a few."),
    ("Tap Save. ", "The new topic is ticked in Settings, and placed just above Historic sites."),
])
h2("Another tag")
para("Anything in OpenStreetMap can be a topic, even if it is not in the list. Choose “Another tag "
     "(type it in)” and type the tag and its value, as listed on the OpenStreetMap wiki "
     "(wiki.openstreetmap.org, Map features): for example shop = chocolate, amenity = drinking_water, "
     "or historic = aircraft. Type * as the value for any value (e.g. cuisine = *), or several values "
     "separated by | for any one of them (e.g. shop = antiques|second_hand).")
h2("Other settings of a topic")
bullets([
    ("Only places that have a name: ", "ticked, unnamed places are left out. Untick it for things that "
     "are often unnamed, such as drinking water, toilets or picnic sites."),
    ("Built-in rule: ", "some built-in topics have rules too detailed for the simple form. They are shown "
     "as “Built-in rule: …” and can be removed with 🗑 but not changed; add your own lines beside them."),
    ("Delete topic ", "(at the bottom when changing a topic) removes it. A deleted built-in topic can be "
     "brought back with “Restore built-in topics”."),
])
note("Very common kinds of place (restaurants, gas stations, churches) can give thousands of results "
     "over a big area. Use a smaller distance, or narrow them by name.", lead="Tip: ", fill="E3F2FD")

page_break()

# ── 5 ────────────────────────────────────────────────────────────────────────
h1("5.  Finding places near you or near a place")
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
h1("6.  Finding places along a trip")
steps([
    ("Tap “🚗 Along a trip” ", "at the top. A To box appears."),
    ("From: ", "leave it empty to start where you are, or type where the trip starts."),
    ("To: ", "type where the trip goes: a town, an address, a landmark, or a latitude and longitude."),
    ("Stops (if you want them): ", "tap “＋ Add a stop” and type a place the trip goes through on the "
     "way, the same way as the To. Add more for more stops, up to 10; they are visited in order, top "
     "to bottom. Leave a Stop box empty to skip it, or tap ✕ to remove it."),
    ("Tap Search. ", "The app works out the driving route, draws it in blue, and then looks along it "
     "one stretch at a time. The list fills in as it goes, and the progress bar and the line under "
     "the title say which part it is on."),
])
phones([("trip-empty", "A trip: From, a stop and To."),
        ("trip", "Asheville to Gatlinburg: the route and the places along it."),
        ("trip-spot", "🔎 Looking around mile 29 of the trip.")])
bullets([
    ("The list is in trip order: ", "each place shows the mile (or km) of the trip where you reach "
     "it and how far it is off the road, e.g. “Mile 42 · 1.3 mi off”. “On route” means the road "
     "passes right by it; “route passes it” means the road goes through a park or other large area."),
    ("The summary line ", "gives the trip’s length, the driving time (without stops or traffic) and "
     "the two ends."),
    ("Long trips take longer. ", "A trip across a state takes a few seconds to a minute; a trip across "
     "the country can take several minutes. You can tap Stop at any time and keep what was found."),
    ("Stops ", "show on the map as numbered orange circles; point at one (on a computer) to see the "
     "mile of the trip where you reach it. The summary line says how many stops the trip has."),
    ("⇅ swaps From and To ", "and turns the stops round, for the trip home."),
    ("Add a stop from the map: ", "on a trip, tap the map and choose “➕ Add a stop here”, or tap a "
     "place and choose “➕ Add as a stop” in its details. The app puts the new stop in its right place "
     "in the order (by where the route passes nearest it), names it, and searches the trip again."),
    ("“Trip to here” ", "in a place’s details plans a trip from your From box (or where you are) to "
     "that place (section 8)."),
])
h2("Looking around one spot of the trip (🔎)")
para("After a trip search a 🔎 marker sits on the blue route (the third picture above). Use it to look at one stretch of the "
     "road more closely, for example where you plan to stop for the night:")
steps([
    ("Drag 🔎 along the route, ", "or tap the blue route line where you want to look. The marker "
     "stays on the road: let go anywhere near the route and it moves to the nearest point of the road."),
    ("The app searches around that spot ", "out to your “Around a place” distance (section 3), which "
     "can reach farther than the “Either side of the route” distance used for the whole trip. A dashed "
     "circle shows the area, and the list shows the places nearest the spot first."),
    ("A bar at the top of the list ", "says which mile (or km) of the trip you are looking at, e.g. "
     "“🔎 Looking around Mile 29 of the trip”. Each place’s details also give the mile of the trip "
     "where you pass it and how far it is off the road."),
    ("Drag or tap again ", "to look at another spot."),
    ("Tap “↩ Whole trip” ", "to go back to the places along the whole route."),
])
h2("Tracking your drive (🚗 Track)")
para("On the road, Tim’s Travels can follow you along the trip and show only the places still ahead, "
     "so the list does not fill up with places you have already passed.")
steps([
    ("Search the trip first. ", "A bar at the top of the list says “Track your drive to see only the "
     "places ahead”."),
    ("Tap “🚗 Track”. ", "Allow the app to use your location if asked. A blue dot shows where you are "
     "and the map follows it."),
    ("The list keeps only the places at or ahead of you, ", "nearest first in trip order, each with how "
     "far ahead it is and how far off the road, e.g. “12 mi ahead · 0.4 mi off”. Places you have "
     "passed drop off the list and the map as you go. The bar shows your mile of the trip and how many "
     "places are ahead."),
    ("A new Search while tracking ", "looks only from where you are to the end of the trip, which is "
     "quicker on a long trip."),
    ("Tap “■ Stop” ", "to stop tracking; all the places come back."),
])
phone("trip-track", "Tracking at mile 29 of the trip: only the places ahead are listed.", width=2.6)
bullets([
    ("Off the route: ", "if you are more than about a mile from the route (a detour, or before you "
     "reach the start), the dot turns grey, the bar says “Off the route” and all the places show until "
     "you are back on it."),
    ("Moving the map ", "stops it following you; tap the bar’s text to follow again."),
    ("The screen stays on ", "while tracking, on browsers that allow it. Tracking uses the GPS and the "
     "battery: plug the phone in on a long drive."),
    ("Tracking works only while Tim’s Travels is open on the screen. ", "Your position stays on your "
     "device; it is not sent anywhere."),
])
note("Let a passenger work the app. Do not use it while you are driving.", lead="Safety: ", fill="FFF4D6")
note("The route is the fastest driving route by the OSRM route service. It may not be the road you "
     "take: to make it follow a different road, add a stop on that road, such as a town it passes "
     "through.", lead="Tip: ", fill="E3F2FD")

page_break()

# ── 6 ────────────────────────────────────────────────────────────────────────
h1("7.  The list of places, and the topic buttons")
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
h1("8.  A place’s details: directions, website and more")
para("Tap a place in the list or its dot on the map. On a computer, pointing at a dot shows its "
     "name. The details box shows what OpenStreetMap knows about the place:")
figure("desk-popup", "A place’s details on a computer.", width=6.5)
table(["Item", "What it is"], [
    ["Name, topic and distance", "The distance is from the search centre, or the trip mile and how far "
                                 "off the road. When you look around one spot of a trip (🔎), the "
                                 "distance is from the spot, and a 🛣 line gives the trip mile and how "
                                 "far off the road."],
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
    ["➕ Add as a stop", "On a trip only: makes this place a stop on the trip and searches the trip "
                        "again (section 6)."],
    ["📒 I visited", "Adds the place to your places visited, with today’s date and time (section 10). "
                    "After that the button shows “✓ Visited” and the date, and the place is marked "
                    "“✓ visited” in the list."],
], [1.9, 4.6])
note("Directions and the other buttons open other apps and web sites, which get the place’s position "
     "only when you tap them. Tim’s Travels itself needs no account.", lead="Note: ", fill="E3F2FD")

page_break()

# ── 8 ────────────────────────────────────────────────────────────────────────
h1("9.  Tapping the map")
para("Tap or click anywhere on the map (away from a place’s dot) for a small menu. After a trip "
     "search, a tap on the blue route line looks around that spot of the trip instead (section 6).")
phone("tapmenu", "Tapping the map.", width=2.1)
table(["Choice", "What it does"], [
    ["📍 Search around here", "Searches around that spot with your “Around a place” distance."],
    ["🚗 Trip from here", "Makes that spot the start of a trip. If the To box is empty, type where the "
                         "trip goes and tap Search."],
    ["🏁 Trip to here", "Searches a trip from your From box (or where you are) to that spot."],
    ["➕ Add a stop here", "On a trip only: makes that spot a stop on the trip and searches the trip "
                          "again (section 6)."],
    ["📒 Log a visit here", "Adds a visit at that spot to your places visited (section 10)."],
], [1.9, 4.6])
para("The menu also shows the spot’s latitude and longitude.")

page_break()

# ── 10 ───────────────────────────────────────────────────────────────────────
h1("10.  Places visited")
para("Tim’s Travels keeps a diary of the places you have been, in a database on your device: the "
     "place, the date and time, the type of place, your comments and where it is. Tap 📒 at the top "
     "to see it.")
phones([("visit-form", "Logging a visit from a place’s details."),
        ("visits", "Places visited, newest first.")])
h2("Logging a visit")
bullets([
    ("From a place found: ", "tap the place, then “📒 I visited” in its details. The name, type of "
     "place, address and position are filled in, with today’s date and the time now."),
    ("From the map: ", "tap the spot, then “📒 Log a visit here”. The nearest address is looked up; "
     "type the place’s name if it is not filled in."),
    ("By hand: ", "tap 📒, then “+ Add a visit”, for a place you went to before, or one the app does "
     "not list. “◎ Use my location” adds where you are now."),
])
para("Check or change the details, add your comments (who you were with, what you liked, what to "
     "see next time), and tap Save. Change the date and time for a visit in the past.")
table(["Item", "What it is"], [
    ["Place", "The name of the place. Needed."],
    ["Type of place", "One of your topics, or “Other / not listed”. If a topic is later deleted, the "
                      "visit keeps its type."],
    ["Date and Time", "When you were there. The date is needed."],
    ["Comments", "Anything you like, up to a few pages."],
    ["Position", "The address and latitude/longitude, when known. “Show on map” goes there."],
], [1.7, 4.8])
h2("The list")
bullets([
    ("Newest first, ", "with the date, time, type of place and the start of your comments."),
    ("Search ", "finds visits by any word of the name, type, comments or address."),
    ("Tap a visit ", "to read it all, change it, show it on the map, or delete it (Delete visit, at "
     "the bottom; it asks first)."),
])
figure("desk-visits", "Places visited on a computer.", width=5.0)
warning("Your visits are kept only in this browser on this device. They are lost if you delete the "
        "app, clear the browser’s data for this site, or (on an iPhone) use it in Safari without "
        "installing it and leave it unused for weeks. Install the app (section 1) and archive your "
        "visits to a computer now and then (section 11).", lead="Keep a copy: ")

page_break()

# ── 11 ───────────────────────────────────────────────────────────────────────
h1("11.  Archiving your visits to a computer, and restoring them")
para("Tap 📒, then “💾 Archive / restore…”.")
phone("archive", "Archive visits.", width=2.6)
h2("Saving an archive file")
steps([
    ("Which visits: ", "All, or Between dates (choose the first and last date)."),
    ("Kind of file: ", "Spreadsheet (.csv) or Backup (.json); see the table below."),
    ("If you want, tick “After saving, remove these visits from this device” ", "to make room or "
     "start a new year afresh. The app asks again after the file is saved."),
    ("Tap “Save archive file”.", ""),
])
table(["Kind of file", "What it is for"], [
    ["Spreadsheet (.csv)", "Opens in Excel, Numbers, LibreOffice Calc or Google Sheets. One row per visit, "
                           "oldest first: date, time, place, type, comments, address, latitude, longitude "
                           "and a Google Maps link. For reading, sorting and printing. It cannot be "
                           "restored into the app."],
    ["Backup (.json)", "Everything about the visits, plus your topics and which are ticked. It can be "
                       "restored into Tim’s Travels on this or another device (below)."],
], [1.7, 4.8])
para("The file is named like tims-travels-visits-2026-12-14.csv. Where it goes depends on the device:")
table(["Device", "Where the file goes"], [
    ["Windows PC (Chrome or Edge)", "A Save window opens: choose a folder, for example Documents, and "
                                    "Save. If it does not, the file goes to the Downloads folder."],
    ["Mac", "Chrome or Edge: a Save window, as on Windows. Safari and Firefox: the Downloads folder."],
    ["Linux computer", "Chrome or Chromium: a Save window. Firefox: the Downloads folder."],
    ["iPhone or iPad", "The Share sheet opens: “Save to Files” (iCloud Drive or On My iPhone), Mail it "
                       "to yourself, or AirDrop it to a Mac."],
    ["Android phone or tablet", "The Share sheet opens: save it to Drive or Files, Gmail it to "
                                "yourself, or use Quick Share to send it to a Windows PC."],
], [1.9, 4.6])
note("To get a file from a phone onto a PC: e-mail it to yourself and save the attachment on the PC; "
     "or save it to iCloud Drive, Google Drive or OneDrive and open that on the PC.", lead="Tip: ",
     fill="E3F2FD")
warning("Only remove visits from the device once you have checked that the archive file is saved where "
        "you can find it: it is then the only copy. A Backup (.json) file can bring them back; a "
        "spreadsheet cannot.", lead="Before removing: ")
h2("Restoring from a backup")
steps([
    ("Put the backup (.json) file where the device can open it ", "(on a phone: in Files or Drive, or "
     "open the e-mail attachment first)."),
    ("Tap 📒, then “💾 Archive / restore…”, then “Restore from a backup file…”, ", "and choose the file."),
    ("The visits in the file are added. ", "Visits already on the device are kept and not doubled; a "
     "visit changed since the backup keeps the newer copy."),
    ("If the file has topics, the app asks whether to replace yours with them. ", "OK replaces your "
     "topics and ticks with the backup’s; Cancel keeps yours."),
])
para("The same way moves your diary to a new phone: make a Backup (.json) on the old one, and restore "
     "it on the new one.")

page_break()

# ── 12 ───────────────────────────────────────────────────────────────────────
h1("12.  The map: zooming, street, topo and satellite")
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
h1("13.  Using it with no signal")
bullets([
    ("The app itself is kept on the device ", "once it has been opened online, so it opens with no "
     "signal, and so does this manual."),
    ("Map pictures you have already looked at are kept ", "(up to a few thousand), so the map still "
     "shows areas you have viewed. Elsewhere it is grey until you are online."),
    ("Searches need a connection: ", "finding places, planning routes and looking up town names all "
     "use online services. Do your searches before you leave, or wherever you have signal."),
    ("Places visited work offline: ", "log, read and change visits, and save an archive file, with no "
     "signal (looking up the address of a spot needs a connection; type it instead)."),
    ("Your settings, topics and last search boxes ", "are remembered on the device."),
])

page_break()

# ── 11 ───────────────────────────────────────────────────────────────────────
h1("14.  Where the information comes from, and limits")
table(["Information", "Source"], [
    ["Places", "OpenStreetMap, © OpenStreetMap contributors, through the free Overpass services."],
    ["Routes", "OSRM (Open Source Routing Machine) on OpenStreetMap roads, through "
               "routing.openstreetmap.de or the OSRM demo server."],
    ["Towns and addresses you type", "OpenStreetMap through the Nominatim service, or the Photon "
                                     "service if Nominatim cannot be reached."],
    ["Maps", "Esri World Street Map, World Topo Map and World Imagery (Esri and its data providers)."],
    ["Your location", "Your device’s own GPS or location service. It is used to search and, when you "
                      "ask, saved with a visit; it is not sent anywhere else."],
    ["Your topics and places visited", "Kept only on your device, in the browser’s storage for this "
                                       "app. Nothing is sent to anyone; archive files go only where you "
                                       "save them."],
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
h1("15.  Troubleshooting")
table(["Problem", "What to do"], [
    ["“Choose at least one topic first”", "Open ⚙ Settings and tick at least one topic."],
    ["“Nothing of the chosen topics within …”", "Make the distance bigger, or tick more topics, in "
                                                 "⚙ Settings."],
    ["“Could not find …”", "Check the spelling and add the state, e.g. “Gatlinburg, TN”. Or tap the "
                           "map at the place you mean (section 9)."],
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
    ["My new topic finds nothing", "Use “Try it around the middle of the map” over a town where you "
                                   "know there are some. Check the tag on the OpenStreetMap wiki; "
                                   "untick “Only places that have a name”; or remove the name word."],
    ["A topic finds the wrong places", "Narrow it with a word in “and the name contains…”, or move it "
                                       "higher in Edit topics if another topic is taking its places."],
    ["I deleted or changed a built-in topic by mistake", "⚙ Settings, Edit topics, Restore built-in "
                                                         "topics."],
    ["“Give the place a name” when saving a visit", "Type the place’s name. After a tap on the map the "
                                                     "address can take a few seconds to fill it in."],
    ["My visits are gone", "They are kept in this browser on this device only: they are not in another "
                           "browser, in Safari if you saved them in the installed app (or the other "
                           "way round), or after the browser’s data was cleared. Restore your last "
                           "Backup (.json) file (section 11)."],
    ["The archive file cannot be found", "Look in the Downloads folder (computer), or in Files or Drive "
                                         "where you saved it (phone). Search the computer for "
                                         "“tims-travels-visits”."],
    ["“… is not a Tim’s Travels backup file”", "Restore needs a Backup (.json) file. A spreadsheet "
                                                "(.csv) cannot be restored."],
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
