from pathlib import Path
import re
from html import escape
from reportlab.pdfgen import canvas
from reportlab.platypus import BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, PageBreak
from reportlab.platypus.tableofcontents import TableOfContents
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output' / 'pdf'
OUT.mkdir(parents=True, exist_ok=True)
FONT = Path('C:/Windows/Fonts')
for name, file in [('Body','calibri.ttf'),('BodyBold','calibrib.ttf'),('BodyItalic','calibrii.ttf'),('BodyBI','calibriz.ttf')]:
    pdfmetrics.registerFont(TTFont(name, str(FONT/file)))
pdfmetrics.registerFontFamily('Body', normal='Body', bold='BodyBold', italic='BodyItalic', boldItalic='BodyBI')

INK = colors.HexColor('#192532')
ACCENT = colors.HexColor('#173B58')
MUTED = colors.HexColor('#52616D')
W,H = A4
styles = {
    'body': ParagraphStyle('body',fontName='Body',fontSize=11.2,leading=15.1,textColor=INK,spaceAfter=7,allowWidows=0,allowOrphans=0),
    'speech': ParagraphStyle('speech',fontName='Body',fontSize=11,leading=14,textColor=INK,spaceAfter=6,allowWidows=0,allowOrphans=0),
    'h2': ParagraphStyle('h2',fontName='BodyBold',fontSize=19,leading=23,textColor=ACCENT,spaceAfter=17,keepWithNext=True),
    'h3': ParagraphStyle('h3',fontName='BodyBold',fontSize=13,leading=16.5,textColor=ACCENT,spaceBefore=10,spaceAfter=6,keepWithNext=True),
    'bullet': ParagraphStyle('bullet',fontName='Body',fontSize=11.2,leading=15.1,textColor=INK,leftIndent=13,firstLineIndent=-10,spaceAfter=5,allowWidows=0,allowOrphans=0),
    'title': ParagraphStyle('title',fontName='BodyBold',fontSize=32,leading=37,textColor=ACCENT,spaceAfter=24),
    'subtitle': ParagraphStyle('subtitle',fontName='Body',fontSize=16,leading=23,textColor=INK,spaceAfter=22),
    'small': ParagraphStyle('small',fontName='Body',fontSize=10.5,leading=15,textColor=MUTED,spaceAfter=12),
    'toc0': ParagraphStyle('toc0',fontName='BodyBold',fontSize=11,leading=15,textColor=ACCENT,spaceBefore=9,spaceAfter=4,leftIndent=0),
    'toc1': ParagraphStyle('toc1',fontName='Body',fontSize=9.7,leading=12,textColor=INK,leftIndent=14,firstLineIndent=0,spaceAfter=1),
}

def inline(text):
    text=escape(text)
    text=re.sub(r'\[([^\]]+)\]\((https?://[^)]+)\)',r'<link href="\2" color="#245D87"><u>\1</u></link>',text)
    text=re.sub(r'\*\*(.+?)\*\*',r'<b>\1</b>',text)
    text=re.sub(r'`([^`]+)`',r'<font name="Body">\1</font>',text)
    return text

class StudyDoc(BaseDocTemplate):
    def __init__(self,path,short,title):
        super().__init__(str(path),pagesize=A4,leftMargin=54,rightMargin=54,topMargin=57,bottomMargin=51,
                         title=title,author='Study preparation from supplied course notes and project source',
                         pageCompression=1)
        self.short=short
        frame=Frame(54,51,W-108,H-108,id='normal',leftPadding=0,rightPadding=0,topPadding=0,bottomPadding=0)
        self.addPageTemplates(PageTemplate(id='all',frames=[frame],onPage=self.decorate))

    def decorate(self,c,doc):
        c.saveState()
        if doc.page>1:
            c.setFont('Body',9)
            c.setFillColor(MUTED)
            c.drawString(54,H-31,self.short)
            c.setStrokeColor(colors.HexColor('#CCD6DD'))
            c.setLineWidth(.4)
            c.line(54,H-39,W-54,H-39)
        c.setFont('Body',9)
        c.setFillColor(MUTED)
        c.drawString(54,29,'Distributed Systems | B.Tech Computer Engineering')
        c.drawRightString(W-54,29,str(doc.page))
        c.restoreState()

    def afterFlowable(self,f):
        if hasattr(f,'bookmark'):
            self.canv.bookmarkPage(f.bookmark)
            self.canv.addOutlineEntry(f.getPlainText(),f.bookmark,level=f.heading_level,closed=False)
            self.notify('TOCEntry',(f.heading_level,f.getPlainText(),self.page,f.bookmark))

def build(md,name,short):
    lines=md.read_text(encoding='utf-8').splitlines()
    first=next(i for i,l in enumerate(lines) if l.startswith('## '))
    title=lines[0][2:]
    pre='\n'.join(lines[1:first]).strip().split('\n\n')
    story=[Spacer(1,62),Paragraph(inline(title),styles['title']),Paragraph(inline(pre[0]),styles['subtitle']),Spacer(1,25)]
    for p in pre[1:]: story.append(Paragraph(inline(p.replace('\n',' ')),styles['small']))
    story.extend([Spacer(1,23),Paragraph('Textbook explanations and worked examples<br/>Prepared 29 October 2026',styles['small']),PageBreak(),Paragraph('Contents',styles['h2'])])
    toc=TableOfContents(); toc.levelStyles=[styles['toc0'],styles['toc1']]; toc.dotsMinLevel=0
    story.extend([toc])
    paragraphs=[]; count=0; section=''
    def flush():
        if paragraphs:
            style=styles['speech'] if section.startswith('Part A.') else styles['body']
            story.append(Paragraph(inline(' '.join(paragraphs)),style)); paragraphs.clear()
    for line in lines[first:]:
        if not line.strip(): flush(); continue
        if line.startswith('## '):
            flush(); story.append(PageBreak()); count+=1
            section=line[3:]
            p=Paragraph(inline(line[3:]),styles['h2']); p.bookmark=f'section{count}'; p.heading_level=0; story.append(p)
        elif line.startswith('### '):
            flush(); count+=1
            p=Paragraph(inline(line[4:]),styles['h3']); p.bookmark=f'section{count}'; p.heading_level=1; story.append(p)
        elif line.startswith('- '):
            flush(); story.append(Paragraph('&#8226; '+inline(line[2:]),styles['bullet']))
        elif re.match(r'^\d+\. ',line):
            flush(); story.append(Paragraph(inline(line),styles['bullet']))
        else: paragraphs.append(line)
    flush()
    out=OUT/name
    doc=StudyDoc(out,short,title)
    doc.multiBuild(story)
    reader=PdfReader(out)
    print(f'{out.name}: {len(reader.pages)} pages; {len(md.read_text(encoding="utf-8").split())} words')
    pages=[p.extract_text() or '' for p in reader.pages]
    assert all(len(p.strip())>50 for p in pages), 'Blank or near-empty page'
    assert all('\ufffd' not in p for p in pages), 'Replacement glyph in text'
    return len(reader.pages)

# Independently verify the worked numerical results.
assert ((150-100)+(160-220))/2 == -5
assert (220-100)-(160-150) == 110
assert abs(2*20e-6*100-.004)<1e-12
assert max(7,4)+1==8
assert [max(a,b) for a,b in zip([0,2],[3,0])]==[3,2]
assert 300*3==900 and 300-2*128==44
assert 500-50+200+50==700

if __name__=='__main__':
    build(ROOT/'output/notes/01_Loop_Project_Viva.md','01_Loop_Project_Viva.pdf','Loop | Project viva guide')
    build(ROOT/'output/notes/02_Distributed_Systems_Study_Notes.md','02_Distributed_Systems_Study_Notes.pdf','Distributed Systems | Units I-IV and laboratory foundations')
