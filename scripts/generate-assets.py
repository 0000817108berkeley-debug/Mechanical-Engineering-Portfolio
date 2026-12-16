"""Rebuild clearly labeled, original portfolio sample assets and content.

Run only to reset the demonstration content: this overwrites portfolio.json.
Photos are downloaded from Unsplash; no image is a photograph of Kevin.
"""
from pathlib import Path
import argparse, json, math, wave, struct, urllib.request, html
from concurrent.futures import ThreadPoolExecutor

parser = argparse.ArgumentParser(description='Recreate demo content and original sample assets. This resets portfolio.json; it is not needed for normal development.')
parser.add_argument('--reset-sample-content', action='store_true', help='Explicitly replace the editable portfolio JSON with the original demo content.')
if not parser.parse_args().reset_sample_content:
    parser.error('Pass --reset-sample-content only if you intend to replace portfolio.json. Back up personal edits first.')

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'public' / 'assets'
for folder in ['profile','logos','resume','work','coursework','afrotc','nature','veterans-history','piano']:
    (ASSETS / folder).mkdir(parents=True, exist_ok=True)
for year in range(2023,2027): (ASSETS / 'projects' / str(year)).mkdir(parents=True,exist_ok=True)
(ROOT / 'src' / 'content').mkdir(parents=True,exist_ok=True)

def save(path, text):
    target=ASSETS/path; target.parent.mkdir(parents=True,exist_ok=True); target.write_text(text,encoding='utf-8')

def svg(body, code='CONCEPT / SAMPLE', bg='#151e28', accent='#91c5df'):
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" role="img">
    <defs><pattern id="grid" width="30" height="30" patternUnits="userSpaceOnUse"><path d="M30 0H0V30" fill="none" stroke="#6b8193" stroke-opacity=".09"/></pattern>
    <linearGradient id="metal" x2="1" y2="1"><stop stop-color="#8a9eaa"/><stop offset=".45" stop-color="#435662"/><stop offset="1" stop-color="#243542"/></linearGradient>
    <linearGradient id="dark" x2=".8" y2="1"><stop stop-color="#526575"/><stop offset="1" stop-color="#1c2c38"/></linearGradient></defs>
    <rect width="600" height="600" fill="{bg}"/><rect width="600" height="600" fill="url(#grid)"/>
    <g fill="none" stroke="#6b8193" stroke-width="1" opacity=".3"><path d="M36 60V36H60M540 36h24v24M36 540v24h24M540 564h24v-24"/><path d="M300 72v456M72 300h456" stroke-dasharray="3 10"/></g>
    <g stroke="{accent}" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">{body}</g>
    <text x="38" y="548" font-family="monospace" font-size="10" letter-spacing="2" fill="#8a9dab">{html.escape(code)}</text>
    <text x="562" y="548" text-anchor="end" font-family="monospace" font-size="10" fill="#7b8c98">ILLUSTRATION</text></svg>'''

def bolt(cx,cy,r=7): return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#16232e"/><path d="M{cx-3} {cy}h6M{cx} {cy-3}v6" stroke-width="1"/>'
def box(x,y,w,h,d=28):
    return f'<path d="M{x} {y}l{d} {-d}h{w}l{-d} {d}Z" fill="#607482"/><path d="M{x+w} {y}l{d} {-d}v{h}l{-d} {d}Z" fill="#263e4d"/><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" fill="url(#dark)"/>'

drawings=[]
# Spherical wrist: three intersecting precision rings on a machined base.
drawings.append('''<ellipse cx="300" cy="443" rx="139" ry="42" fill="#0d141c" stroke="none"/>
<path d="M192 407v32c0 36 216 36 216 0v-32" fill="url(#dark)"/><ellipse cx="300" cy="407" rx="108" ry="32" fill="url(#metal)"/>
<path d="M266 396V290h68v106" fill="url(#metal)"/>
<ellipse cx="300" cy="266" rx="135" ry="125" fill="#172632"/>
<ellipse cx="300" cy="266" rx="112" ry="102" fill="#111d27"/>
<g transform="rotate(-32 300 266)"><ellipse cx="300" cy="266" rx="62" ry="121" fill="none" stroke="#7897aa" stroke-width="18"/><ellipse cx="300" cy="266" rx="62" ry="121" fill="none"/></g>
<ellipse cx="300" cy="266" rx="122" ry="45" fill="none" stroke="#526e82" stroke-width="17"/><ellipse cx="300" cy="266" rx="122" ry="45" fill="none"/>
<circle cx="300" cy="266" r="24" fill="url(#metal)"/><circle cx="300" cy="266" r="9" fill="#182934"/>
<path d="M300 266l75-80m-75 80h102m-102 0v-102" stroke-dasharray="6 6" stroke-width="1"/>
<path d="M150 129v280m-8-280h16m-16 280h16M165 110h270m-270-8v16m270-16v16" stroke="#5c788b" stroke-width="1"/>
<text x="130" y="290" transform="rotate(-90 130 290)" font-family="monospace" font-size="11" fill="#91c5df" stroke="none">3-AXIS / CONCEPT</text>'''+''.join(bolt(x,y) for x,y in [(300,147),(182,266),(418,266),(300,385),(232,409),(368,409)]))
# articulated arm
drawings.append('''<ellipse cx="275" cy="458" rx="148" ry="28" fill="#0d141c" stroke="none"/>'''+box(188,404,146,32,26)+'''
<path d="M218 403v-58l42-7 19 65Z" fill="url(#metal)"/>
<path d="M237 354l-47-121 42-19 57 121Z" fill="url(#metal)"/>
<path d="M213 233l114-91 30 34-123 88Z" fill="url(#dark)"/>
<path d="M338 153l89 60-16 28-91-52Z" fill="url(#metal)"/>
<circle cx="257" cy="350" r="33" fill="url(#metal)"/><circle cx="257" cy="350" r="13" fill="#14202a"/>
<circle cx="214" cy="239" r="31" fill="url(#metal)"/><circle cx="214" cy="239" r="12" fill="#14202a"/>
<circle cx="339" cy="169" r="26" fill="url(#metal)"/><circle cx="339" cy="169" r="10" fill="#14202a"/>
<path d="M406 220l32 12-4 40-13 6m-15-58-13 26 8 26 12 4" fill="none" stroke-width="9"/>
<path d="M410 289h38l-8 55h-22Z" fill="#263c48"/><path d="M415 306h28"/>
<path d="M160 239c-10-81 64-143 147-128M146 240l14 13 12-16" fill="none" stroke-dasharray="4 5"/>
<text x="106" y="140" font-family="monospace" font-size="11" stroke="none" fill="#91c5df">MOTION STUDY</text>''')
# exploded enclosure
drawings.append('''<ellipse cx="300" cy="456" rx="156" ry="28" fill="#0d141c" stroke="none"/>
<path d="M154 325l119-68 185 106-119 70Z" fill="url(#metal)"/>
<path d="M154 325v67l185 107v-66Z" fill="url(#dark)"/><path d="M339 433l119-70v67l-119 69Z" fill="#213845"/>
<path d="M178 330l96-52 159 88-95 55Z" fill="#152b36"/>
<path d="M178 330v27l160 89v-25M338 446l95-55v-25" fill="none"/>
<path d="M154 211l119-68 185 106-119 70Z" fill="url(#metal)"/><path d="M154 211v15l185 107v-14M339 333l119-69v-15" fill="#334c5e"/>
<path d="M184 212l89-50 154 89-89 50Z" fill="none"/>
<path d="M172 238v72M273 176v72M438 275v72M338 333v72" stroke-dasharray="4 5"/>
<circle cx="223" cy="399" r="14" transform="skewY(29) translate(0 -120)" fill="#16232e"/>
<path d="M372 425v27m15-36v27m15-36v27" stroke-width="6"/>
<text x="93" y="120" font-family="monospace" font-size="11" stroke="none" fill="#91c5df">EXPLODED ASSEMBLY</text>''')
# heat exchanger
drawings.append(box(169,201,245,190,43)+''.join(f'<path d="M{184+i*14} 220v149l43-42V177" fill="none" stroke="#a3a6a1" stroke-width="4"/>' for i in range(16))+'''<path d="M137 245h-28v110h28m317-145h34v112h-34" fill="none" stroke="#c4a886" stroke-width="18"/><path d="M100 421h380m-360-10v20m339-20v20" stroke-width="1"/><text x="240" y="445" font-size="11" stroke="none" fill="#c4a886" font-family="monospace">THERMAL STUDY</text>''')
# gripper
drawings.append(box(227,325,134,95,25)+'''<path d="M247 325l-56-68v-96h34v82l55 53m59 29 56-68v-96h-34v82l-55 53" fill="url(#metal)"/><path d="M191 161h60v27h-26m170-27h-60v27h26" fill="url(#metal)"/><circle cx="239" cy="297" r="15" fill="#263b48"/><circle cx="347" cy="297" r="15" fill="#263b48"/><path d="M258 217h76m-76 0 10-7m-10 7 10 7m66-7-10-7m10 7-10 7"/><rect x="259" y="145" width="67" height="65" rx="5" fill="none" stroke-dasharray="4 6"/>''')
# turbine
drawings.append('''<circle cx="300" cy="300" r="156" fill="#1a2a36"/><circle cx="300" cy="300" r="137" fill="#0f1b24"/>'''+''.join(f'<path d="M300 278C328 200 391 199 419 230Q341 221 320 293Z" fill="url(#metal)" transform="rotate({i*30} 300 300)"/>' for i in range(12))+'''<circle cx="300" cy="300" r="40" fill="url(#metal)"/><circle cx="300" cy="300" r="17" fill="#1b303d"/><path d="M125 112h350M125 101v22M475 101v22" stroke-width="1"/><text x="256" y="98" font-size="10" stroke="none" fill="#91c5df" font-family="monospace">FLOW / CONCEPT</text>''')
# test frame
drawings.append('''<path d="M180 432V157h240v275M205 432V183h190v249" fill="url(#metal)"/>'''+box(158,425,282,28,20)+box(215,227,170,37,16)+'''<path d="M267 265v45l19 20v45h27v-45l19-20v-45" fill="url(#metal)"/><path d="M300 185v42M300 375v50" stroke-width="11"/><path d="M148 330h65m175 0h65" stroke-dasharray="4 5"/><path d="M300 290v-25m0 25-8-8m8 8 8-8M300 353v25m0-25-8 8m8-8 8 8" stroke="#c3b49f"/>''')
# gear reduction
def gear(cx,cy,r,n=16):
    pts=[]
    for i in range(n*4):
        a=i*2*math.pi/(n*4); rr=r if i%4 in [0,3] else r*1.15; pts.append(f'{cx+rr*math.cos(a):.1f},{cy+rr*math.sin(a):.1f}')
    return f'<polygon points="{" ".join(pts)}" fill="url(#metal)"/><circle cx="{cx}" cy="{cy}" r="{r*.65}" fill="#1c303d"/><circle cx="{cx}" cy="{cy}" r="{r*.22}" fill="url(#metal)"/>'
drawings.append(gear(251,311,109)+gear(420,206,64,12)+''.join(f'<circle cx="{251+75*math.cos(i*math.pi/3):.1f}" cy="{311+75*math.sin(i*math.pi/3):.1f}" r="14" fill="#12212b"/>' for i in range(6))+'''<path d="M159 424l281-281" stroke-dasharray="5 6" stroke-width="1"/>''')
# truss bridge
drawings.append('''<path d="M104 376l115-54 296 0-115 54Z" fill="#203441"/><path d="M104 376v19h296v-19l115-54v20l-115 53" fill="#172a36"/><path d="M104 374l74-118h148l74 118M104 374h296M178 256l74 118 74-118M178 256v118m148-118v118" fill="none" stroke-width="8"/><path d="M219 320l74-118h148l74 118M293 202l74 118 74-118M178 256l115-54m33 54 115-54" fill="none" stroke-width="7"/><path d="M102 425h300m-300-8v16m300-16v16" stroke-width="1"/>''')
# circuit
drawings.append('''<path d="M144 222l112-65 220 127-112 65Z" fill="#213d44"/><path d="M144 222v105l220 128V349m0 106 112-65V284" fill="#172e36"/>
<path d="M200 227l55-32 119 69-55 32Z" fill="#263e4b"/><path d="M236 230l23-14 65 37-24 14Z" fill="#10222c"/>
<path d="M165 274l53 31 43-25 69 40m-165-20 53 31 43-25 69 40m-165-20 53 31 43-25 69 40" fill="none" stroke="#a4bbaa"/>
<path d="M383 354v70m20-81v70m20-81v70m20-81v70" stroke-width="5"/><circle cx="179" cy="252" r="6"/><circle cx="315" cy="335" r="6"/>''')
# airfoil
drawings.append('''<path d="M110 332Q165 170 474 300Q260 310 110 332Z" fill="url(#metal)"/><path d="M110 332Q220 276 474 300" fill="none"/><path d="M110 332l40 44Q270 355 514 344l-40-44M150 376Q250 326 514 344" fill="url(#dark)"/>
<path d="M85 222q180-98 410 20M85 189q180-98 410 20M85 411q180 42 410-8" fill="none" stroke="#6a93ac" stroke-dasharray="5 5"/>
<path d="M200 159l12-7-13-2m158 262 15-2-12-6" fill="none"/>''')
# suspension
drawings.append('''<path d="M286 119v66m0 226v69" stroke="#98b7c9" stroke-width="18"/><circle cx="286" cy="110" r="18" fill="#233847"/><circle cx="286" cy="488" r="18" fill="#233847"/><rect x="261" y="178" width="50" height="239" rx="12" fill="url(#metal)"/>'''+''.join(f'<path d="M246 {194+i*29}q100-20 81 13l-80 18" fill="none" stroke="#a4b0b7" stroke-width="8"/>' for i in range(7))+'''<path d="M380 175v244m-8-244h16m-16 244h16" stroke-width="1"/><text x="402" y="331" transform="rotate(-90 402 331)" font-family="monospace" font-size="11" stroke="none" fill="#91c5df">DAMPING STUDY</text>''')
# caliper
drawings.append('''<g transform="rotate(-28 300 300)"><rect x="133" y="290" width="346" height="35" fill="url(#metal)"/><path d="M155 290V177h30v84h45v29m-75 35v98h28v-70h45v-28" fill="url(#metal)"/><path d="M326 290V191h-28v71h-45v28m73 35v83h-28v-57h-45v-26" fill="url(#metal)"/><rect x="272" y="280" width="79" height="55" fill="#253d4b"/><rect x="284" y="290" width="49" height="22" fill="#13212a"/>'''+''.join(f'<path d="M{360+i*8} 292v{16 if i%5==0 else 8}" stroke-width="1"/>' for i in range(14))+'''</g>''')
# linkage
drawings.append('''<path d="M155 404l110-201 179 99-75 122Z" fill="none" stroke="#3e5768" stroke-width="27"/><path d="M155 404l110-201 179 99-75 122Z" fill="none"/><path d="M130 429h50m-40 0-10 15m23-15-10 15m23-15-10 15M348 449h45m-32 0-10 15m23-15-10 15m23-15-10 15"/>'''+''.join(f'<circle cx="{x}" cy="{y}" r="18" fill="url(#metal)"/><circle cx="{x}" cy="{y}" r="6" fill="#13212b"/>' for x,y in [(155,404),(265,203),(444,302),(369,424)])+'''<path d="M237 147q83-7 131 68m-12-5 13 7 1-15" fill="none" stroke-dasharray="4 6"/>''')
# lathe part
drawings.append('''<g transform="rotate(-27 300 300)"><path d="M142 258h78v-28h155v28h76v84h-76v28H220v-28h-78Z" fill="url(#metal)"/><ellipse cx="142" cy="300" rx="22" ry="42" fill="#233a48"/><ellipse cx="451" cy="300" rx="22" ry="42" fill="#536b7a"/><ellipse cx="451" cy="300" rx="10" ry="21" fill="#142733"/><path d="M220 230v140m155-140v140m-140-135v130m125-130v130"/><path d="M140 300h315" stroke-dasharray="6 4" stroke-width="1"/></g>''')
# pendulum
drawings.append(box(173,428,238,26,22)+'''<path d="M217 427V160h152v267" fill="none" stroke="#637d8d" stroke-width="16"/><path d="M295 161l94 185" stroke-width="5"/><circle cx="295" cy="161" r="10" fill="#aec5d2"/><circle cx="389" cy="346" r="32" fill="url(#metal)"/><path d="M295 186v212m-75-14q90 57 180-7" fill="none" stroke-dasharray="4 6"/><path d="M295 238q17 0 37-14" fill="none"/><text x="312" y="265" font-family="serif" font-size="18" stroke="none" fill="#91c5df">θ</text>''')

names=[('Spherical Wrist Robot','spherical-wrist','Robotics'),('ROS2 Robotic Bartender','robotic-bartender','Robotics & controls'),('Weatherproof SDR Enclosure','sdr-enclosure','Mechanical design'),('Sample: Compact Heat Exchanger','heat-exchanger','Thermal systems'),('Sample: Parallel Gripper','parallel-gripper','Mechanism design'),('Sample: Turbine Study','turbine-study','Fluid mechanics'),('Sample: Materials Test Fixture','test-fixture','Testing & validation'),('Sample: Gear Reduction','gear-reduction','Machine design'),('Sample: Truss Structure','truss-structure','Structural analysis'),('Sample: Sensor Housing','sensor-housing','Design & electronics'),('Sample: Airfoil Study','airfoil-study','Aerodynamics'),('Sample: Suspension Assembly','suspension','Dynamics'),('Sample: Precision Measurement','measurement','Engineering fundamentals'),('Sample: Four-bar Linkage','four-bar','Kinematics'),('Sample: Machined Shaft','machined-shaft','Manufacturing'),('Sample: Pendulum Experiment','pendulum','Dynamics')]
projects=[]
for i,(title,slug,category) in enumerate(names):
    year=2026-i//4; path=f'projects/{year}/{slug}/cover.svg'
    save(path,svg(drawings[i],f'{year} / {slug.upper()}',bg=['#151e28','#17212b','#18252b','#252a2c'][i%4],accent=['#91c5df','#b0c7cf','#a8c6c5','#c4baa9'][i%4]))
    projects.append({'id':slug,'title':title,'year':year,'category':category,'date':f'{year} · date to add','sample':i>2,'course':'Course to add','team':'Placeholder: add team members.','contributions':'Placeholder: describe your specific contribution and distinguish it from the team’s work.','cover':f'assets/{path}','overview':'Sample: this project entry demonstrates the portfolio layout. Replace the illustration and text with your actual project documentation. No design, analysis, or results are claimed.','blocks':[{'id':f'{slug}-overview','type':'text','title':'Project notes','text':'Placeholder: describe the problem, your design approach, and the evidence you collected. Add only the content blocks that help tell this project’s story.','sample':True}]})

def resource(id,title,category='Reference sheets',src='assets/coursework/sample-notes.pdf',kind='pdf',**extra):
    return dict(id=id,title=title,category=category,kind=kind,src=src,sample=True,**extra)

projects[0]['blocks']=[
 {'id':'wrist-intro','type':'text','title':'Project overview','sample':True,'text':'Illustrative case study — not a record of completed work. This example explores how a compact three-axis wrist could orient an end effector about a common center. The diagrams, planning notes, and mathematical notation are included to demonstrate the presentation format. Replace this entire narrative with the actual project.'},
 {'id':'wrist-requirements','type':'list','title':'Design requirements','sample':True,'items':['Example requirement: define the required orientation workspace and payload before selecting actuators.','Example requirement: provide access for assembly, wiring, and inspection.','Example requirement: document mechanical stops and pinch points.']},
 {'id':'wrist-analysis','type':'text','title':'Engineering analysis','sample':True,'text':'Illustrative approach: establish coordinate frames at the wrist center, express the end-effector orientation with rotation matrices, and check candidate geometry for interference. A real analysis would state assumptions, link dimensions, load cases, and uncertainty.'},
 {'id':'wrist-equation','type':'equation','title':'Orientation model · illustrative','sample':True,'text':'R = Rz(θ₁) Ry(θ₂) Rx(θ₃)\nτ = Jᵀ F\n\nNotation only. No numerical result or validated model is implied.'},
 {'id':'wrist-cad','type':'image','title':'CAD concept & assembly','sample':True,'src':projects[0]['cover'],'text':'Original schematic illustration, not production CAD. Three intersecting rings indicate rotational axes.'},
 {'id':'wrist-iterations','type':'list','title':'Design iterations','sample':True,'items':['Concept A — compare a nested-ring arrangement against a compact linkage.','Concept B — review bearing access and cable routing.','Concept C — document the selected architecture and the reasoning behind it.']},
 {'id':'wrist-manufacture','type':'text','title':'Manufacturing & assembly','sample':True,'text':'Example documentation: add drawings, material choices, manufacturing constraints, assembly photographs, and notes on fit. Explain what you made, which processes you used, and how inspection informed revisions.'},
 {'id':'wrist-validation','type':'list','title':'Testing & validation','sample':True,'items':['Proposed test: compare commanded and measured orientation across the workspace.','Proposed test: inspect cable clearance at joint limits.','Proposed test: record repeatability with stated instrumentation and uncertainty.']},
 {'id':'wrist-results','type':'text','title':'Results & lessons learned','sample':True,'text':'Placeholder: no results are available for this illustrative example. Add measured outcomes, comparison to your requirements, limitations, and the changes you would make in the next iteration.'},
 {'id':'wrist-gallery','type':'gallery','title':'Design gallery','sample':True,'images':[{'id':'wrist-gal-1','src':projects[0]['cover'],'alt':'Sample three-axis wrist schematic','caption':'Concept illustration · sample','sample':True},{'id':'wrist-gal-2','src':projects[4]['cover'],'alt':'Sample parallel gripper schematic','caption':'End-effector study · sample','sample':True}]},
 {'id':'wrist-report','type':'document','title':'Project report','sample':True,'resource':resource('wrist-report-resource','Sample project report','Project reports','assets/coursework/sample-report.pdf')},
 {'id':'wrist-slides','type':'document','title':'Design review presentation','sample':True,'resource':resource('wrist-slides-resource','Sample design review','Presentations','assets/coursework/sample-presentation.pdf',original='assets/coursework/sample-presentation.pptx')},
 {'id':'wrist-demo','type':'video','title':'Demonstration video · sample','sample':True,'src':'assets/projects/2026/spherical-wrist/sample-motion.mp4','text':'Synthetic motion graphic to demonstrate the video player. Not a recording of a physical robot.'},
 {'id':'wrist-model','type':'model','title':'Interactive model','sample':True,'text':'Reserved for a future 3D model or simulation. Add a dedicated lazy-loaded viewer when the model is ready.'}
]

workdata=[('kuiper','Amazon — Project Kuiper','Hardware Engineering Intern','Kirkland, WA','June 2026 – September 2026','amazon','Hardware engineering'),('ssl','UC Berkeley Space Sciences Laboratory','MAVEN/SEP Research Assistant','Berkeley, CA','September 2025 – Present','ssl','Space science research'),('caee','UC Berkeley CAEE','Engineering Peer Tutor','Berkeley, CA','August 2025 – Present','caee','Engineering education'),('gemstar','Gemstar Manufacturing','Engineering Intern','Minnesota','June 2025 – August 2025','gemstar','Manufacturing engineering')]
work=[]
for id,org,role,location,dates,logo,area in workdata:
    work.append(dict(id=id,organization=org,role=role,location=location,dates=dates,logo=f'assets/logos/{logo}.svg',description=f'Placeholder: add a concise description of your role in {area.lower()}.',bullets=['Placeholder: describe a responsibility and your individual contribution.','Placeholder: explain an engineering method, tool, or process you used.','Placeholder: add a verified outcome or lesson learned; include numbers only when supported.'],resources=[resource(f'{id}-resource','Sample supporting document','Work documentation','assets/coursework/sample-report.pdf')]))

# Deliberately typographic stand-ins rather than invented official marks.
for slug,main,sub in [('amazon','amazon','PROJECT KUIPER'),('ssl','BERKELEY','SPACE SCIENCES LAB'),('caee','Cal','ENGINEERING / CAEE'),('gemstar','GEMSTAR','MANUFACTURING'),('cal','Cal','UNIVERSITY OF CALIFORNIA')]:
    serif=main=='Cal'; color='#cfb67c' if serif else '#c9d2db'
    save(f'logos/{slug}.svg',f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 140"><title>{html.escape(main)} typographic placeholder logo</title><text x="150" y="69" text-anchor="middle" font-family="{'Georgia,serif' if serif else 'Arial,sans-serif'}" font-size="{65 if serif else 34}" font-style="{'italic' if serif else 'normal'}" font-weight="bold" fill="{color}">{main}</text><text x="150" y="98" text-anchor="middle" font-family="Arial,sans-serif" letter-spacing="2" font-size="10" fill="#98a8b8">{sub}</text><text x="150" y="122" text-anchor="middle" font-family="monospace" font-size="7" letter-spacing="1" fill="#70808e">PLACEHOLDER WORDMARK</text></svg>''')

semesters=[]
sems=[('Spring 2027','Senior'),('Fall 2026','Senior'),('Spring 2026','Junior'),('Fall 2025','Junior'),('Spring 2025','Sophomore'),('Fall 2024','Sophomore'),('Spring 2024','Freshman'),('Fall 2023','Freshman')]
course_titles=[['Design elective','Engineering elective','Technical elective','Breadth course'],['Dynamic Systems & Feedback','Introduction to Robotics','Engineering elective','Breadth course'],['Mechanical design','Thermal systems','Manufacturing','Technical elective'],['Dynamics','Fluid mechanics','Materials','Engineering analysis'],['Solid mechanics','Differential equations','Engineering design','Breadth course'],['Statics','Linear algebra','Programming','Breadth course'],['Physics','Calculus','Engineering foundations','Breadth course'],['Introduction to engineering','Calculus','Chemistry','Breadth course']]
for i,(label,level) in enumerate(sems):
    sid=label.lower().replace(' ','-'); courses=[]
    for j,title in enumerate(course_titles[i]):
        actual=i==1 and j<2; cid=f'{sid}-course-{j+1}'; code=('ME 132' if j==0 else 'EECS C106A') if actual else f'SAMPLE {j+1:02d}'
        resources=[resource(cid+'-notes','Sample typed reference sheet'),resource(cid+'-image','Sample handwritten notes','Handwritten cheat sheets','assets/coursework/sample-handwritten.png','image')]
        if j==0: resources += [resource(cid+'-presentation','Sample presentation','Presentations','assets/coursework/sample-presentation.pdf',original='assets/coursework/sample-presentation.pptx'),resource(cid+'-report','Sample project report','Project reports','assets/coursework/sample-report.pdf')]
        courses.append(dict(id=cid,code=code,title=title if actual else f'Sample: {title}',sample=not actual,status='planned' if i==0 else 'in progress' if i==1 else 'completed',description='Sample: add a brief course description and the topics you explored. These resources demonstrate the document viewer and are not actual coursework submissions.',instructor='Placeholder: instructor to add',resources=resources))
    semesters.append(dict(id=sid,label=label,level=level,courses=courses))

photosources={
 'profile/architecture.jpg':'photo-1487958449943-2429e8be8625',
 'nature/mountain.jpg':'photo-1469474968028-56623f02e42e',
 'nature/forest.jpg':'photo-1441974231531-c6227db76b6e',
 'nature/lake.jpg':'photo-1470770841072-f978cf4d019e',
 'nature/coast.jpg':'photo-1475924156734-496f6cac6ec1',
 'afrotc/flight.jpg':'photo-1436491865332-7a61a109cc05',
 'afrotc/horizon.jpg':'photo-1470770841072-f978cf4d019e',
 'afrotc/trail.jpg':'photo-1469474968028-56623f02e42e',
 'afrotc/woodland.jpg':'photo-1441974231531-c6227db76b6e',
 'piano/piano.jpg':'photo-1520523839897-bd0b52f945a0',
 'veterans-history/archive.jpg':'photo-1455390582262-044cdead277a'
}
def download(pair):
    path,uid=pair; target=ASSETS/path
    if target.exists(): return
    url=f'https://images.unsplash.com/{uid}?auto=format&fit=crop&w=1400&q=82&fm=jpg'
    try:
        req=urllib.request.Request(url,headers={'User-Agent':'Mozilla/5.0'})
        with urllib.request.urlopen(req,timeout=40) as r: target.write_bytes(r.read())
        print('photo',path)
    except Exception as e: print('PHOTO DOWNLOAD FAILED',path,str(e))
with ThreadPoolExecutor(max_workers=6) as ex: list(ex.map(download,photosources.items()))

def photo(id,src,alt,caption): return dict(id=id,src=f'assets/{src}',alt=alt,caption=caption,sample=True,position='50% 50%')
afrotc=[photo('af-flight','afrotc/flight.jpg','Stock photograph of an aircraft wing above clouds','Stock placeholder · flight'),photo('af-horizon','afrotc/horizon.jpg','Stock landscape photograph of a mountain lake','Stock placeholder · landscape'),photo('af-trail','afrotc/trail.jpg','Stock mountain landscape','Stock placeholder · outdoors'),photo('af-woodland','afrotc/woodland.jpg','Stock forest photograph','Stock placeholder · woodland')]
nature=[photo('nature-mountain','nature/mountain.jpg','Sunlight on a rugged mountain peak','Stock placeholder · mountains'),photo('nature-forest','nature/forest.jpg','Light filtering through a green forest','Stock placeholder · forest'),photo('nature-lake','nature/lake.jpg','Mountain landscape reflected in a lake','Stock placeholder · reflection'),photo('nature-coast','nature/coast.jpg','Ocean coast in evening light','Stock placeholder · coast')]
veterans=dict(id='veterans-history',title='Veterans History Project',year=2026,category='Eagle Scout Service Project',date='Date to add',course='',team='Placeholder: add collaborators and interview participants with permission.',contributions='Placeholder: describe your individual role and project scope.',cover='assets/veterans-history/archive.jpg',overview='Placeholder: tell the story of your Eagle Scout service project and how it preserves veterans’ experiences. The cover is a stock photograph; the documents and media below are illustrative samples.',blocks=[{'id':'vh-story','type':'text','title':'Preserving personal histories','text':'Placeholder: explain the project’s purpose, your planning process, and how the interviews and historical materials were organized. Add permissions and accessibility transcripts alongside any recordings.','sample':True},{'id':'vh-document','type':'document','title':'Historical documents','resource':resource('vh-doc','Sample archive document','Reference sheets','assets/coursework/sample-report.pdf'),'sample':True},{'id':'vh-audio','type':'audio','title':'Recording player · sample','src':'assets/piano/sample-tones.wav','text':'Synthetic demonstration tones only. Replace with an interview recording and transcript.','sample':True},{'id':'vh-video','type':'video','title':'Video player · sample','src':'assets/projects/2026/spherical-wrist/sample-motion.mp4','text':'Synthetic motion graphic only. Replace with a project video.','sample':True}])
data={
 'schemaVersion':1,'settings':{'showPlaceholders':True},
 'profile':{'name':'Kevin Yi','discipline':'Mechanical Engineering','university':'University of California, Berkeley','graduation':'May 2027','location':'Berkeley, California','introduction':'I am a Mechanical Engineering student at UC Berkeley with interests in mechanical design, robotics, thermal systems, aerospace, and advanced manufacturing. I enjoy applying engineering fundamentals to practical design challenges, developing physical prototypes, and exploring the relationship between analytical modeling and real-world performance.','photo':photo('profile-photo','profile/architecture.jpg','Neutral stock architecture photograph; replace with Kevin’s professional portrait','Stock placeholder · your portrait goes here'),'resume':resource('resume','Kevin Yi — Sample Resume','Resume','assets/resume/sample-resume.pdf'),'resumePreview':'assets/resume/sample-resume.png','universityLogo':'assets/logos/cal.svg','linkedin':'https://www.linkedin.com/','github':'https://github.com/'},
 'certifications':[dict(id=f'award-{i}',name=name,organization='Issuing organization to add',date='Date to add',sample=True) for i,name in enumerate(['Sample: Engineering certification','Sample: Academic recognition','Sample: Leadership or service award'],1)],
 'work':work,'projects':projects,'semesters':semesters,
 'afrotc':{'title':'Air Force ROTC','description':'Placeholder: add a short reflection on your Air Force ROTC experience, leadership, and service. These stock photographs are layout examples, not photographs of your experience.','photos':afrotc},
 'nature':{'title':'Nature & Photography','description':'Placeholder: share a few places and perspectives that inspire you outside the workshop. Replace these stock images with your own photographs.','photos':nature},
 'veterans':veterans,
 'piano':{'cover':'assets/piano/piano.jpg','description':'Placeholder: a collection of selected performances. The cover is a stock photograph. The demonstration recording below contains original synthetic tones, not a performance by Kevin.','performances':[{'id':'sample-performance','title':'Sample: Player demonstration','composer':'Original synthetic demonstration','date':'Performance date to add','description':'A short original tone sequence for testing audio playback. Replace with a piece you performed, its composer, date, and recording.','audio':'assets/piano/sample-tones.wav','video':'assets/projects/2026/spherical-wrist/sample-motion.mp4','sample':True}]},
 'contact':{'email':'kevin.yi@example.com','phone':'+1 (555) 010-2027','linkedin':'https://www.linkedin.com/','youtube':'https://www.youtube.com/','sample':True}
}
# Asset-level markers let the public preview keep supplied facts while hiding
# illustrative visuals. Clear these flags when replacing each sample asset.
data['profile']['universityLogoSample'] = True
data['profile']['linksSample'] = True
data['piano']['coverSample'] = True
for entry in data['work']:
    entry['logoSample'] = True
for entry in data['projects'] + [data['veterans']]:
    entry['coverSample'] = True
    for key in ['date', 'course']:
        if entry.get(key) and not entry[key].startswith('Placeholder:'):
            entry[key] = 'Placeholder: ' + entry[key]
(ROOT/'src/content/portfolio.json').write_text(json.dumps(data,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')

# A short original tone sequence, not a performance or copyrighted composition.
rate=22050
with wave.open(str(ASSETS/'piano/sample-tones.wav'),'w') as wav:
    wav.setnchannels(1); wav.setsampwidth(2); wav.setframerate(rate)
    values=[]
    for freq in [261.63,329.63,392.0,523.25,392.0,329.63,261.63]:
        for i in range(int(rate*.55)):
            t=i/rate; envelope=min(1,t/.015)*math.exp(-5*t)
            values.append(int(6000*envelope*(math.sin(2*math.pi*freq*t)+.22*math.sin(2*math.pi*freq*2*t))))
    wav.writeframes(struct.pack('<'+'h'*len(values),*values))

credits='# Asset provenance\n\nAll sample content is for layout evaluation, not a claim about Kevin Yi.\n\n'
credits+='Engineering SVG illustrations, typographic logo placeholders, sample documents, slide deck, synthetic audio, and motion graphic were created for this repository. Company/university wordmarks are clearly labeled typographic placeholders and should be replaced with approved assets.\n\n'
credits+='Stock photography is locally stored and used under the [Unsplash License](https://unsplash.com/license). No stock photograph is represented as Kevin, his photography, or a record of his activities. The profile photograph is architecture, not a person.\n\n| Local asset | Original source |\n| --- | --- |\n'
for p,u in photosources.items(): credits+=f'| `{p}` | [Unsplash photograph](https://images.unsplash.com/{u}) |\n'
credits+='\nReplace all sample assets before publishing a finished personal portfolio. Files are referenced by relative `assets/…` paths in `src/content/portfolio.json`.\n'
(ASSETS/'ASSETS.md').write_text(credits,encoding='utf-8')
print('Content, illustrations, photographs, and audio created.')
