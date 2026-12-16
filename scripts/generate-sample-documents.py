"""Generate the explicitly labeled documents/media used to evaluate the site.

Dependencies: reportlab pymupdf Pillow python-pptx imageio imageio-ffmpeg
This script does not modify portfolio content.
"""
from pathlib import Path
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor
from reportlab.lib.utils import simpleSplit
import pymupdf as fitz
import math
from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
import numpy as np
import imageio.v2 as imageio

ROOT=Path(__file__).resolve().parents[1]
A=ROOT/'public/assets'
INK='#182f40'; MUTED='#5a6a76'; BLUE='#356a8c'; LINE='#d4dce2'

def illustration_font(size, handwritten=False):
    """Prefer platform fonts; Pillow's bundled face keeps regeneration portable."""
    candidates = ([Path('C:/Windows/Fonts/segoepr.ttf')] if handwritten else []) + [
        Path('C:/Windows/Fonts/arial.ttf'),
        Path('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'),
        Path('/System/Library/Fonts/Supplemental/Arial.ttf')]
    for candidate in candidates:
        if candidate.exists(): return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default(size=size)

def text(c,x,y,s,size=10,font='Helvetica',color=INK):
    c.setFillColor(HexColor(color)); c.setFont(font,size); c.drawString(x,y,s)
def paragraph(c,x,y,s,width=504,size=10,leading=15,color=MUTED):
    for line in simpleSplit(s,'Helvetica',size,width): text(c,x,y,line,size,color=color); y-=leading
    return y
def rule(c,y,x=54,width=504):
    c.setStrokeColor(HexColor(LINE)); c.setLineWidth(.6); c.line(x,y,x+width,y)
def section(c,y,title):
    text(c,54,y,title,9,'Helvetica-Bold',BLUE); rule(c,y-8); return y-28
def footer(c,label,page='01'):
    rule(c,43); text(c,54,28,label,7,color=MUTED); text(c,543,28,page,7,color=MUTED)

# US Letter, one page. Every non-user-supplied claim is explicitly a placeholder.
resume=A/'resume/sample-resume.pdf'; resume.parent.mkdir(exist_ok=True,parents=True)
c=canvas.Canvas(str(resume),pagesize=(612,792))
c.setTitle('Kevin Yi - Sample Resume'); c.setAuthor('Portfolio template')
text(c,54,737,'KEVIN YI',26,'Helvetica-Bold')
text(c,54,716,'MECHANICAL ENGINEERING',9,'Helvetica',BLUE)
c.setFillColor(HexColor('#eef3f7')); c.rect(420,716,138,30,fill=1,stroke=0)
text(c,434,728,'SAMPLE RESUME',9,'Helvetica-Bold',BLUE)
text(c,54,693,'kevin.yi@example.com  |  Berkeley, CA  |  Portfolio link to add',8,color=MUTED)
text(c,54,677,'Layout sample only. Replace with your actual resume before publishing.',8,color='#926b29')
y=section(c,646,'EDUCATION')
text(c,54,y,'University of California, Berkeley',11,'Helvetica-Bold')
text(c,54,y-17,'Mechanical Engineering',10)
text(c,422,y-17,'Expected May 2027',9,color=MUTED)
y=section(c,y-52,'EXPERIENCE')
entries=[('Amazon - Project Kuiper','Hardware Engineering Intern','Jun - Sep 2026'),('UC Berkeley Space Sciences Laboratory','MAVEN/SEP Research Assistant','Sep 2025 - Present'),('UC Berkeley CAEE','Engineering Peer Tutor','Aug 2025 - Present'),('Gemstar Manufacturing','Engineering Intern','Jun - Aug 2025')]
for org,role,date in entries:
    text(c,54,y,org,10,'Helvetica-Bold'); text(c,428,y,date,8,color=MUTED)
    text(c,54,y-15,role,9)
    text(c,64,y-31,'- Placeholder: add a verified responsibility, contribution, and outcome.',8.5,color=MUTED)
    y-=61
y=section(c,y-3,'SELECTED PROJECTS')
for title,desc in [('Spherical Wrist Robot','Placeholder: describe design scope and your contribution.'),('ROS2 Robotic Bartender','Placeholder: describe controls, integration, and testing.'),('Weatherproof SDR Enclosure','Placeholder: describe requirements and design decisions.')]:
    text(c,54,y,title,9.5,'Helvetica-Bold'); text(c,54,y-15,desc,8.5,color=MUTED); y-=37
y=section(c,y-1,'TECHNICAL SKILLS')
paragraph(c,54,y,'Placeholder: add the design, analysis, programming, and manufacturing tools you have used.',size=8.5,leading=12)
footer(c,'SAMPLE DOCUMENT / FOR LAYOUT EVALUATION ONLY')
c.save()
doc=fitz.open(resume); doc[0].get_pixmap(matrix=fitz.Matrix(1.5,1.5)).save(str(A/'resume/sample-resume.png')); doc.close()

notes=A/'coursework/sample-notes.pdf'; c=canvas.Canvas(str(notes),pagesize=(612,792))
c.setTitle('Sample Engineering Reference Sheet')
text(c,54,738,'Engineering reference sheet',23,'Helvetica-Bold'); text(c,54,713,'ILLUSTRATIVE SAMPLE / NOT COURSE MATERIAL',9,'Helvetica',BLUE)
y=section(c,670,'01 / DYNAMIC SYSTEMS')
y=paragraph(c,54,y,'A linear mass-spring-damper model is a useful example of how typed notes can be organized. This page demonstrates the document viewer; it is not a submitted assignment or a complete reference.')-20
text(c,80,y,'m x\u0027\u0027(t) + c x\u0027(t) + k x(t) = F(t)',16,'Courier',INK); y-=43
for term,meaning in [('m','Mass'),('c','Damping coefficient'),('k','Spring stiffness'),('F(t)','Applied force')]:
    text(c,80,y,term,10,'Courier-Bold'); text(c,165,y,meaning,10); y-=21
y=section(c,y-15,'02 / WORKFLOW')
for i,s in enumerate(['Draw a free-body diagram and define the coordinates.','State model assumptions and boundary conditions.','Derive the governing equations and check the units.','Compare the model against measured behavior.'],1):
    text(c,62,y,f'{i:02d}',9,'Courier',BLUE); text(c,94,y,s,10); y-=25
y=section(c,y-15,'03 / NOTES & ASSUMPTIONS')
paragraph(c,54,y,'Placeholder: add lecture context, derivations, citations, and worked examples. Handwritten sheets, typed notes, reports, and presentation PDFs can all be attached to a course.',leading=16)
footer(c,'SAMPLE DOCUMENT / FOR VIEWER TESTING ONLY'); c.save()

report=A/'coursework/sample-report.pdf'; c=canvas.Canvas(str(report),pagesize=(612,792))
c.setTitle('Sample Project Report')
text(c,54,738,'Design study',29,'Helvetica-Bold'); text(c,54,708,'SAMPLE PROJECT REPORT',10,'Helvetica',BLUE)
y=section(c,660,'PROJECT CONTEXT')
y=paragraph(c,54,y,'This document is an example of a project report attachment. It illustrates how technical documentation can be previewed without leaving the portfolio. It does not report a completed design or test.')-28
y=section(c,y,'DESIGN REQUIREMENTS')
rows=[('Requirement','How it could be verified'),('Define operating conditions','Document a representative load case'),('Provide assembly access','Review assembly sequence in CAD'),('Maintain alignment','Measure against a stated tolerance')]
for i,(a,b) in enumerate(rows):
    if i==0: c.setFillColor(HexColor('#edf2f6')); c.rect(54,y-11,504,26,fill=1,stroke=0)
    text(c,64,y,a,9,'Helvetica-Bold' if i==0 else 'Helvetica'); text(c,275,y,b,9,'Helvetica-Bold' if i==0 else 'Helvetica'); y-=30
y=section(c,y-20,'VALIDATION PLAN')
y=paragraph(c,54,y,'Describe the test setup, equipment, calibration, procedure, and expected sources of uncertainty. Include photographs of the setup and plots of measured data when available.')-28
y=section(c,y,'RESULTS & LIMITATIONS')
y=paragraph(c,54,y,'No experimental results are included in this sample. Replace this section with your measured outcomes and a clear discussion of limitations. Distinguish observations from predictions.')-30
text(c,54,y,'DOCUMENT STATUS',8,'Helvetica-Bold',BLUE)
text(c,54,y-20,'Illustrative only / replace with your own project documentation.',10,color=MUTED)
footer(c,'SAMPLE DOCUMENT / NOT A RECORD OF COMPLETED WORK'); c.save()

slides=[('Design review','A sample presentation preview','ILLUSTRATIVE CONTENT / REPLACE BEFORE PUBLISHING'),('From requirements to a concept','01  Define the problem\n02  Explore alternatives\n03  Evaluate tradeoffs','No project results are claimed in this example.'),('Testing & next steps','State the test method.\nPresent evidence and uncertainty.\nExplain the next design iteration.','PDF preview + optional original PowerPoint download')]
c=canvas.Canvas(str(A/'coursework/sample-presentation.pdf'),pagesize=(960,540)); c.setTitle('Sample Design Review Presentation')
presentation=Presentation(); presentation.slide_width=Inches(13.333); presentation.slide_height=Inches(7.5)
for index,(title,body,note) in enumerate(slides):
    c.setFillColor(HexColor('#121c26')); c.rect(0,0,960,540,stroke=0,fill=1)
    text(c,64,466,'KEVIN YI / SAMPLE DESIGN REVIEW',11,'Courier',color='#8fb8d1')
    text(c,64,366,title,34,'Helvetica-Bold',color='#eef3f6')
    for j,line in enumerate(body.split('\n')): text(c,64,296-j*39,line,20,color='#b4c3cf')
    c.setStrokeColor(HexColor('#334553')); c.line(64,100,896,100)
    text(c,64,72,note,11,color='#8fa4b4'); text(c,870,72,f'{index+1:02d}',11,'Courier',color='#8fa4b4'); c.showPage()
    slide=presentation.slides.add_slide(presentation.slide_layouts[6]); fill=slide.background.fill; fill.solid(); fill.fore_color.rgb=RGBColor(18,28,38)
    for content,left,top,width,height,size,color in [('KEVIN YI / SAMPLE DESIGN REVIEW',.9,.9,11,.5,12,(143,184,209)),(title,.9,2.15,11,1,32,(238,243,246)),(body,.9,3.45,11,2,21,(180,195,207)),(note,.9,6.4,11,.5,11,(143,164,180))]:
        shape=slide.shapes.add_textbox(Inches(left),Inches(top),Inches(width),Inches(height)); frame=shape.text_frame
        for j,line in enumerate(content.split('\n')):
            p=frame.paragraphs[0] if j==0 else frame.add_paragraph(); p.text=line; p.font.name='Arial'; p.font.size=Pt(size); p.font.color.rgb=RGBColor(*color)
c.save(); presentation.save(str(A/'coursework/sample-presentation.pptx'))

# A readable sample image resource with a handwritten-style system sketch.
font=illustration_font(28, handwritten=True)
small=illustration_font(20)
im=Image.new('RGB',(1000,1300),'#f6f4ee'); d=ImageDraw.Draw(im)
for y in range(160,1210,42):d.line((70,y,930,y),fill='#d8e1e5',width=1)
d.text((75,55),'Sample notes / model setup',font=font,fill='#243f58'); d.text((75,105),'Illustrative image resource - not actual coursework',font=small,fill='#77776b')
d.line((120,320,120,540),fill='#304b68',width=4); d.rectangle((450,375,610,495),outline='#304b68',width=4)
points=[(120,410),(180,410)]+[(190+i*22,390 if i%2==0 else 430) for i in range(10)]+[(420,410),(450,410)]
d.line(points,fill='#304b68',width=4); d.line((610,435,780,435),fill='#304b68',width=4);d.line((760,420,780,435,760,450),fill='#304b68',width=4)
d.text((510,410),'m',font=font,fill='#304b68');d.text((265,338),'k',font=font,fill='#304b68');d.text((715,380),'F(t)',font=font,fill='#304b68')
for j,line in enumerate(['1. Define the coordinate system.','2. Draw the free-body diagram.','3. State the assumptions.','4. Check the dimensions.','','m x\u0027\u0027 + c x\u0027 + k x = F(t)','','Replace this sample with your own notes.']):d.text((90,615+j*57),line,font=font,fill='#304b68')
im.save(A/'coursework/sample-handwritten.png',optimize=True)

# Original silent video; no stock footage or claimed project performance.
font=illustration_font(20); small=illustration_font(13)
mp4=A/'projects/2026/spherical-wrist/sample-motion.mp4'
with imageio.get_writer(str(mp4),fps=24,codec='libx264',quality=7,pixelformat='yuv420p',macro_block_size=16) as writer:
    for i in range(96):
        im=Image.new('RGB',(640,368),'#121c26'); d=ImageDraw.Draw(im)
        d.text((28,25),'Motion study / sample player',font=font,fill='#d8e5ee')
        d.text((28,333),'Synthetic illustration. Not a recording of a physical project.',font=small,fill='#93a9b9')
        d.ellipse((220,86,420,286),outline='#486578',width=2)
        a=i/96*2*math.pi; x=320+100*math.cos(a); y=186+100*math.sin(a)
        d.line((320,186,x,y),fill='#99c9e4',width=5); d.ellipse((x-11,y-11,x+11,y+11),fill='#99c9e4')
        d.ellipse((313,179,327,193),fill='#d2dfe8'); writer.append_data(np.array(im))

for pdf in [notes,report,A/'coursework/sample-presentation.pdf']:
    doc=fitz.open(pdf)
    for i,page in enumerate(doc):
        assert page.get_text().strip(),f'Empty PDF page in {pdf}'
        if i==0: page.get_pixmap(matrix=fitz.Matrix(1,1)).save(str(pdf.with_suffix('.png')))
    print(pdf.name, len(doc),'page(s)'); doc.close()
print('Resume, reference PDFs, PNG notes, editable PPTX, and MP4 created.')
