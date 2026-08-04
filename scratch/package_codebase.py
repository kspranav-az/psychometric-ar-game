import os
import zipfile

workspace_dir = r"c:\Users\MRIGANK\Desktop\psychometric-ar-game"
output_md = os.path.join(workspace_dir, "claude_codebase.md")
output_zip = os.path.join(workspace_dir, "claude_codebase.zip")

exclude_dirs = {
    'node_modules', 'dist', '.git', 'chrome-profile', 'scratch', '.vscode', 'public'
}

exclude_files = {
    'package-lock.json',
    'claude_codebase.md',
    'claude_codebase.zip',
}

# Also skip backup files in root directory
def should_skip_file(root, filename):
    if filename in exclude_files:
        return True
    
    # Check if backup file in root
    if root == workspace_dir:
        if filename.startswith('restored_') or filename.startswith('rebuilt_') or filename.startswith('patched_'):
            return True
            
    # Skip binary/non-text files for the markdown codebase
    ext = os.path.splitext(filename)[1].lower()
    if ext in ['.zip', '.png', '.jpg', '.jpeg', '.gif', '.pdf', '.docx', '.ico', '.mp3', '.mp4', '.ttf', '.woff', '.woff2']:
        return True
        
    return False

# Files we want to include in the markdown codebase
allowed_exts = {'.js', '.jsx', '.html', '.css', '.json', '.txt', '.yml', '.yaml', '.py', 'dockerfile', '.dockerignore'}

def is_text_file(filename):
    ext = os.path.splitext(filename)[1].lower()
    if not ext and filename.lower() == 'dockerfile':
        return True
    return ext in allowed_exts

print("Scanning files...")

files_to_package = []
for root, dirs, files in os.walk(workspace_dir):
    # Modify dirs in-place to skip excluded directories
    dirs[:] = [d for d in dirs if d not in exclude_dirs]
    
    for file in files:
        if should_skip_file(root, file):
            continue
        filepath = os.path.join(root, file)
        relpath = os.path.relpath(filepath, workspace_dir)
        files_to_package.append((filepath, relpath))

# 1. Create the markdown representation
print(f"Creating markdown file: {output_md}")
with open(output_md, 'w', encoding='utf-8') as md_f:
    md_f.write("# Psychometric AR Game Codebase\n\n")
    md_f.write("This file contains the consolidated codebase for reference in Claude.\n\n")
    
    # Write a file list
    md_f.write("## File Structure\n\n")
    for _, relpath in sorted(files_to_package, key=lambda x: x[1]):
        md_f.write(f"- {relpath}\n")
    md_f.write("\n---\n\n")
    
    # Write contents of each file
    for filepath, relpath in sorted(files_to_package, key=lambda x: x[1]):
        if not is_text_file(relpath):
            continue
            
        md_f.write(f"## File: {relpath}\n")
        
        # Determine language for markdown code blocks
        ext = os.path.splitext(relpath)[1].lower()
        lang = "text"
        if ext in ['.js', '.jsx']:
            lang = "javascript"
        elif ext == '.html':
            lang = "html"
        elif ext == '.css':
            lang = "css"
        elif ext == '.json':
            lang = "json"
        elif ext == '.py':
            lang = "python"
        elif ext == '.yml' or ext == '.yaml':
            lang = "yaml"
            
        md_f.write(f"```{lang}\n")
        try:
            with open(filepath, 'r', encoding='utf-8', errors='ignore') as f:
                md_f.write(f.read())
        except Exception as e:
            md_f.write(f"Error reading file: {e}")
        md_f.write("\n```\n\n")
        md_f.write("---\n\n")

# 2. Create the ZIP representation
print(f"Creating ZIP archive: {output_zip}")
with zipfile.ZipFile(output_zip, 'w', zipfile.ZIP_DEFLATED) as zip_f:
    for filepath, relpath in files_to_package:
        zip_f.write(filepath, relpath)

    # Also pack the docx design documents in the zip
    for file in os.listdir(workspace_dir):
        if file.endswith('.docx') and not file.startswith('~$'):
            filepath = os.path.join(workspace_dir, file)
            zip_f.write(filepath, file)

print("Done packaging project codebase!")
