import zipfile
import xml.etree.ElementTree as ET

def get_docx_text(path):
    try:
        doc = zipfile.ZipFile(path)
        xml_content = doc.read('word/document.xml')
        root = ET.fromstring(xml_content)
        
        # Word XML namespaces
        ns = {'w': 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
        
        paragraphs = []
        for p in root.findall('.//w:p', ns):
            texts = p.findall('.//w:t', ns)
            if texts:
                paragraphs.append(''.join([t.text for t in texts]))
        return '\n'.join(paragraphs)
    except Exception as e:
        return f"Error: {e}"

text = get_docx_text(r"c:\Users\MRIGANK\Desktop\psychometric-ar-game\AR-Based Escape Room Design.docx")
with open("extracted_design.txt", "w", encoding="utf-8") as f:
    f.write(text)
print("Extracted successfully to extracted_design.txt")
