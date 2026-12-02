# ghx-titles-gen.py — new/data/titles.json（301件）を旧版のデータ駆動称号へ変換
#
# 出力: tools/ghx-titles.js
#   window.GHX_TITLES = [[カテゴリ,名称,説明,ランク,条件], ...]
#   window.GHX_EFF    = {称号名: 'taxi'|'bus'}      （運賃10％オフ）
#   window.GHX_TELE   = {称号名: 都道府県}           （制覇時の県都転送）
#
# 変換ルール:
#   ・rank: rbronze→1 / rsilver→2 / rgold→3 / 数値はそのまま
#   ・cond: 新版の条件型を旧版 ghx 条件インタープリタの k キーへ変換
#   ・中国語 contaminated 文字を日本語へ置換（舍→舎、强→強 ほか）
#   ・条件と合わない明らかな誤記のみ説明を整える
#
# 使い方: python3 tools/ghx-titles-gen.py
import json, io, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'new', 'data', 'titles.json')
OUT = os.path.join(ROOT, 'tools', 'ghx-titles.js')

rows = json.load(io.open(SRC, encoding='utf-8'))
assert isinstance(rows, list) and len(rows) == 301, len(rows)

# 簡体字→日本語（このデータセットに現れ得るもののみ）
SCRUB = {'东':'東','为':'為','发':'発','变':'変','复':'復','处':'処','样':'様','胜':'勝',
         '离':'離','贴':'貼','门':'門','节':'節','续':'続','进':'進','观':'観','过':'過',
         '还':'還','让':'譲','误':'誤','认':'認','给':'給','难':'難','络':'絡','运':'運',
         '达':'達','远':'遠','违':'違','舍':'舎','强':'強','获':'獲','时':'時','规':'規',
         '样':'様','续':'続',}
FIX_NAME = {'運命のな抽選': '運命の抽選'}
FIX_DESC = {'地方鉄道の夜': 'バスに3回乗った。'}

RANK = {'bronze': 1, 'silver': 2, 'gold': 3, 'rbronze': 1, 'rsilver': 2, 'rgold': 3}

STATMAP = {
    'taxiRides':    lambda v: {'k':'x','key':'taxiRides','n':v},
    'busNight':     lambda v: {'k':'x','key':'nightBusRides','n':v},
    'busRides':     lambda v: {'k':'x','key':'busRides','n':v},
    'walkDist':     lambda v: {'k':'s','key':'walk','n':v},
    'cityVisit':    lambda v: {'k':'x','key':'cityVisit','n':v},
    'townEnc':      lambda v: {'k':'x','key':'townSeen','n':v},
    'lakeVisit':    lambda v: {'k':'x','key':'lakeSeen','n':v},
    'win':          lambda v: {'k':'s','key':'win','n':v},
    'loss':         lambda v: {'k':'x','key':'losses','n':v},
    'skillUses':    lambda v: {'k':'s','key':'sp','n':v},
    'pulls':        lambda v: {'k':'s','key':'pulls','n':v},
    'defN':         lambda v: {'k':'x','key':'defN','n':v},
    'defR':         lambda v: {'k':'x','key':'defR','n':v},
    'defSR':        lambda v: {'k':'x','key':'defSR','n':v},
    'defSSR':       lambda v: {'k':'x','key':'defSSR','n':v},
    'fragsEarned':  lambda v: {'k':'x','key':'frags','n':v},
    'shinkansen':   lambda v: {'k':'x','key':'shinkRides','n':v},
    'islandSeen':   lambda v: {'k':'is','n':v},
    'ownN':         lambda v: {'k':'ownr','r':'N','n':v},
    'ownR':         lambda v: {'k':'ownr','r':'R','n':v},
    'ownSR':        lambda v: {'k':'ownr','r':'SR','n':v},
    'ownSSR':       lambda v: {'k':'ownr','r':'SSR','n':v},
    'onlineWin':    lambda v: {'k':'s','key':'onwin','n':v},
    'winStreak':    lambda v: {'k':'x','key':'streakBest','n':v},
    'lvUps':        lambda v: {'k':'x','key':'lvUps','n':v},
    'onlineBattles':lambda v: {'k':'x','key':'onlineB','n':v},
    'battles':      lambda v: {'k':'x','key':'battles','n':v},
    'maxLvl':       lambda v: {'k':'lvl','n':v},
    'trained':      lambda v: {'k':'trn','n':v},
    'prefClear':    lambda v: {'k':'ld','n':v},
}

def map_cond(c):
    t = c.get('type')
    if t == 'stat':
        fn = STATMAP.get(c['stat'])
        if not fn:
            raise SystemExit('未変換の stat: %s' % c['stat'])
        return fn(c['v'])
    if t == 'prefVisit':
        if 'pref' in c:
            return {'k':'pv','p':c['pref']}
        return {'k':'v','n':c['v']}
    if t == 'regionVisit':
        return {'k':'regv','ps':c['prefs'],'v':c['v']}
    if t == 'ownCity':
        return {'k':'o','n':c['v']}
    if t == 'ownTown':
        return {'k':'t','n':c['v']}
    if t == 'lvlMax':
        return {'k':'lvl','n':c['v']}
    if t == 'rarityFirst':
        return {'k':'ownr','r':c['rar'],'n':1}
    if t == 'visitNames':
        return {'k':'vn','names':c['names']}
    raise SystemExit('未変換の cond type: %s' % t)

def scrub(s):
    for a, b in SCRUB.items():
        s = s.replace(a, b)
    return s

out, eff, tele = [], {}, {}
seen = set()
suspects = []
for r in rows:
    name = FIX_NAME.get(r['name'], scrub(r['name']))
    desc = FIX_DESC.get(r['name'], scrub(r['desc']))
    rank = RANK.get(r['rank'], r['rank'])
    if not isinstance(rank, int):
        raise SystemExit('unknown rank: %r in %s' % (r['rank'], r['name']))
    cond = map_cond(r['cond'])
    if name in seen:
        continue
    seen.add(name)
    out.append([r['cat'], name, desc, rank, cond])
    e = r.get('effect') or {}
    if 'taxiDisc' in e:
        eff[name] = 'taxi'
    if 'busDisc' in e:
        eff[name] = 'bus'
    if 'teleportPref' in e:
        tele[name] = e['teleportPref']
    # 簡体字の残留チェック
    for ch in name + desc:
        if ch in SCRUB:
            suspects.append((r['name'], ch))

if suspects:
    print('警告: 置換漏れの疑い:', suspects[:20])

with io.open(OUT, 'w', encoding='utf-8') as f:
    f.write('/*GHX-TITLES-V1*/\n')
    f.write('// 自動生成: tools/ghx-titles-gen.py（出典: new/data/titles.json 301件）\n')
    f.write('// 旧版 1.15 のデータ駆動称号システム（ghx）用。手での編集はしない。\n')
    f.write('window.GHX_TITLES=')
    f.write(json.dumps(out, ensure_ascii=False, separators=(',', ':')))
    f.write(';\n')
    f.write('window.GHX_EFF=')
    f.write(json.dumps(eff, ensure_ascii=False, separators=(',', ':')))
    f.write(';\n')
    f.write('window.GHX_TELE=')
    f.write(json.dumps(tele, ensure_ascii=False, separators=(',', ':')))
    f.write(';\n')

from collections import Counter
print('出力: %s' % OUT)
print('称号数: %d（重複排除後）' % len(out))
print('カテゴリ:', dict(Counter(x[0] for x in out)))
print('効果: taxi=%s bus=%s teleport=%d' % (
    [k for k, v in eff.items() if v == 'taxi'],
    [k for k, v in eff.items() if v == 'bus'],
    len(tele)))
print('rank分布:', dict(Counter(x[3] for x in out)))