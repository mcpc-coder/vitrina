import sys, json, struct, os
src, out = sys.argv[1], sys.argv[2]
with open(src,'rb') as f:
    data = f.read()
# pickle header: 4 bytes size(=4), 4 bytes header_size, then 4 bytes, 4 bytes json length
hs = struct.unpack('<I', data[4:8])[0]
jl = struct.unpack('<I', data[12:16])[0]
hdr = json.loads(data[16:16+jl].decode('utf-8'))
base = 8 + hs
def walk(node, path):
    for name, n in node.get('files', {}).items():
        p = os.path.join(path, name)
        if 'files' in n:
            os.makedirs(os.path.join(out,p), exist_ok=True)
            walk(n, p)
        else:
            if n.get('unpacked'): 
                print('UNPACKED', p); continue
            off = int(n['offset']); size = n['size']
            os.makedirs(os.path.dirname(os.path.join(out,p)) or out, exist_ok=True)
            with open(os.path.join(out,p),'wb') as g:
                g.write(data[base+off: base+off+size])
            print(size, p)
walk(hdr, '')
