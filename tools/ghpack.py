# ghpack.py — 旧版ゲームのパック（GHPACK1）展開・再圧縮ツール
#
# 形式:
#   - 各パック先頭の8バイトはヘッダ（GHPA…）。以降はエントリをgzipストリームが
#     隙間なく連結した並べ方。エントリ名・オフセット・サイズは index.html 内の
#     マニフェスト（script id="gh-manifest" のJSON）が持つ。
#   - パックと一部のエントリにはSHA-256 整合検証値があり、再圧縮後は
#     マニフェストを書き換えて整合を取り直す必要がある（repackがやる）。
#
# 使い方:
#   python3 tools/ghpack.py extract          # 全エントリを work/ に展開
#   python3 tools/ghpack.py repack           # work/ をパックへ再格納しマニフェスト更新
#   python3 tools/ghpack.py info [エントリ名]  # エントリ一覧・内容先頭を表示
import re, json, gzip, zlib, hashlib, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = os.path.join(ROOT, 'work')
INDEX = os.path.join(ROOT, 'index.html')

def load_manifest():
    s = open(INDEX, encoding='utf-8').read()
    m = re.search(r'(<script id="gh-manifest" type="application/json">)(.*?)(</script>)', s, re.S)
    if not m:
        raise SystemExit('マニフェストが見つかりません')
    return s, m, json.loads(m.group(2))

def entry_path(name):
    p = os.path.join(WORK, name.replace('/', '_'))
    return p

def cmd_extract():
    _, _, man = load_manifest()
    os.makedirs(WORK, exist_ok=True)
    n = 0
    opaque = []
    for name, e in man['entries'].items():
        raw = open(os.path.join(ROOT, e['file']), 'rb').read()
        comp = raw[e['offset']:e['offset'] + e['bytes']]
        if comp[:2] == b'\x1f\x8b':
            data = gzip.decompress(comp)
        else:
            # gzip以外の形式（history-* など）はそのままのバイト列を取り出す
            data = comp
            opaque.append(name)
        open(entry_path(name), 'wb').write(data)
        n += 1
    json.dump(man, open(os.path.join(WORK, '_manifest.json'), 'w'), ensure_ascii=False)
    json.dump(opaque, open(os.path.join(WORK, '_opaque.json'), 'w'))
    print(f'{n}エントリを work/ に展開しました（不透明エントリ {len(opaque)}件）')

def cmd_repack():
    s, m, man = load_manifest()
    # 各パックのエントリを新しいオフセットで並べ直す
    opaque = set()
    op = os.path.join(WORK, '_opaque.json')
    if os.path.exists(op):
        opaque = set(json.load(open(op)))
    new_entries = {}
    for name, e in man['entries'].items():
        data = open(entry_path(name), 'rb').read()
        if name in opaque:
            comp = data  # そのまま再格納
        else:
            comp = gzip.compress(data, 9)
        new_entries[name] = comp
    # マニフェストのsha256検証値持ちエントリは、展開時の値か現在の値か
    # → work/ の内容が正。再圧縮後にパック単位でsha256を作り直す。
    packs = {}
    for pack_name in man['packs']:
        packs[pack_name] = {'header': None, 'chunks': []}
    # エントリをファイルごとにグループ化し、元のオフセット順に連結
    by_file = {}
    for name, e in man['entries'].items():
        by_file.setdefault(e['file'], []).append((e['offset'], name, e))
    new_manifest = json.loads(json.dumps(man))  # deep copy
    for fname, items in by_file.items():
        items.sort()
        raw = open(os.path.join(ROOT, fname), 'rb').read()
        header = raw[:8]
        out = bytearray(header)
        for _, name, e in items:
            comp = new_entries[name]
            off = len(out)
            out += comp
            ne = new_manifest['entries'][name]
            ne['offset'] = off
            ne['bytes'] = len(comp)
            if 'sha256' in ne:
                ne['sha256'] = hashlib.sha256(comp).hexdigest()
        open(os.path.join(ROOT, fname), 'wb').write(bytes(out))
        new_manifest['packs'][fname] = {
            'bytes': len(out),
            'sha256': hashlib.sha256(bytes(out)).hexdigest(),
        }
    # index.html のマニフェストを書き換え
    new_json = json.dumps(new_manifest, ensure_ascii=False, separators=(',', ':'))
    s2 = s[:m.start(2)] + new_json + s[m.end(2):]
    open(INDEX, 'w', encoding='utf-8').write(s2)
    print('再格納とマニフェスト更新が完了しました')

def cmd_info(what=None):
    _, _, man = load_manifest()
    items = man['entries'].items()
    for name, e in items:
        if what and what not in name:
            continue
        p = entry_path(name)
        size = os.path.getsize(p) if os.path.exists(p) else -1
        head = ''
        if size > 0:
            with open(p, 'rb') as f:
                head = f.read(100).decode('utf-8', 'replace').replace('\n', ' ')
        print(f'{name:16s} {e["file"]}@{e["offset"]:>9} +{e["bytes"]:>8}B  展開後:{size:>9}B  {head[:80]}')

if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'info'
    if cmd == 'extract':
        cmd_extract()
    elif cmd == 'repack':
        cmd_repack()
    elif cmd == 'info':
        cmd_info(sys.argv[2] if len(sys.argv) > 2 else None)
    else:
        raise SystemExit('不明なコマンド: ' + cmd)