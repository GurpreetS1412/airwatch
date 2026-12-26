import re
core=open('src/core.js',encoding='utf8').read()
tpl=open('src/template.html',encoding='utf8').read()
frag=tpl.replace('//@@CORE@@',core)
pass
# standalone: real document
title=re.search(r'<title>.*?</title>',frag).group(0)
body=frag.replace(title,'',1).replace('<meta name="claude:viewport-fit-sides" content="cover">','',1)
html=('<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n'
 '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n'+title+'\n'
 '<style>:root{color-scheme:light}body{margin:0}[hidden]{display:none!important}</style>\n</head>\n<body>\n'+body+'\n</body>\n</html>\n')
open('index.html','w',encoding='utf8').write(html)
print(len(frag),len(html))
