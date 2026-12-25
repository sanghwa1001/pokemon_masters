#!/usr/bin/env python3
"""포켓몬 그림(앞모습·뒷모습)을 재서 실측값 파일 두 개를 통째로 다시 만듦.

포켓몬을 추가하거나 그림을 바꾼 뒤 한 번 실행하면 끝(게임 코드는 고칠 필요 없음):
    python3 tools/update_sprites.py

필요한 것: python3, Pillow(없으면 python3 -m pip install Pillow)
게임은 file://로 열려 브라우저가 그림의 픽셀을 읽을 수 없으므로 미리 재 둔다.
"""
import json
import re
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SPRITES = ROOT / 'images/pokemon/pokemon'
# 포케로그가 그리는 몸 크기(원본 px, 모든 프레임 평균 √(폭×높이)). 여기 없는 새 포켓몬은 그림 크기 그대로 나옴(포케로그의 기본 규칙)
POKEROGUE_SIZES = json.loads((ROOT / 'tools/pokerogue_sizes.json').read_text(encoding='utf-8'))
SAME_SIZE = 0.05  # 이 비율 안의 차이는 같은 그림의 동작 차이로 보고 배율을 바꾸지 않음(도트가 고르게 보임)
CATEGORY_SUFFIX = {'normal': '', 'mega': '_mega', 'gmax': '_gmax'}

HEADER = """// 자동 생성 파일 — 직접 고치지 말 것. 그림을 추가·변경한 뒤 python3 tools/update_sprites.py 실행
// 폴더 → 그림 이름 → 실측값(원본 px, 투명 제외). 쓰는 곳은 script.js의 computeSpriteLayout() 하나
// x, y: 0번 프레임의 (프레임 중심 - 그림 중심) — 더하면 그림이 박스 정중앙에 옴. w, h: 0번 프레임의 그림 크기
// topSafety / bottomSafety: 동작 중 0번 프레임보다 더 올라가는 / 내려가는 폭
// spanX: 전체 동작이 차지하는 폭의 가운데 - 0번 프레임 그림의 가운데 — 포케로그처럼 전체 폭의 가운데를 자리에 맞춤
// effectW, effectH: 모든 프레임 그림 크기의 평균(이펙트 크기용)
// size: 원본 그림 크기가 포케로그(없으면 같은 종의 움직이는 그림)와 다른 것만 — 크기를 맞추는 배율(없으면 1)
"""


def measure(path):
    alpha = Image.open(path).convert('RGBA').getchannel('A')
    width, height = alpha.size
    count = max(1, round(width / height))  # script.js computeSpriteLayout()과 같은 규칙
    fw = width / count
    boxes = [alpha.crop((round(i * fw), 0, round((i + 1) * fw), height)).getbbox() for i in range(count)]
    first = boxes[0]
    boxes = [b for b in boxes if b]
    if not first:
        raise ValueError(f'첫 프레임이 비어 있음: {path}')
    x0, y0, x1, y1 = first
    mean = lambda values: round(sum(values) / len(values), 1)
    return count, {
        'x': fw / 2 - (x0 + x1) / 2, 'y': height / 2 - (y0 + y1) / 2, 'w': x1 - x0, 'h': y1 - y0,
        'topSafety': y0 - min(b[1] for b in boxes),
        'bottomSafety': max(b[3] for b in boxes) - y1,
        'spanX': (min(b[0] for b in boxes) + max(b[2] for b in boxes)) / 2 - (x0 + x1) / 2,
        'effectW': mean([b[2] - b[0] for b in boxes]), 'effectH': mean([b[3] - b[1] for b in boxes]),
    }


def number(v):
    return f'{round(v, 3) + 0:g}'


def id_order(name):
    return [(0, int(p), '') if p.isdigit() else (1, 0, p) for p in name.split('-')]


def build(folder, species):
    counts, data = {}, {}
    for path in sorted((SPRITES / folder).glob('*.png'), key=lambda p: id_order(p.stem)):
        counts[path.stem], data[path.stem] = measure(path)
    targets = POKEROGUE_SIZES[folder.split('_')[0]]
    for name, m in data.items():
        if name in targets:
            size = targets[name] / (m['effectW'] * m['effectH']) ** 0.5
            if abs(size - 1) > SAME_SIZE:
                m['size'] = size
            continue
        # 정지 그림인데 같은 종의 다른 폼은 움직이는 그림이면 그쪽 크기를 따름(기본 폼 우선)
        if counts[name] > 1 or name not in species:
            continue
        kin = [n for n in data if species.get(n) == species[name] and counts[n] > 1]
        if kin:
            size = data[species[name] if species[name] in kin else kin[0]]['h'] / m['h']
            if size != 1:
                m['size'] = size
    return data


def write(path, const, folders, species):
    out = [HEADER + f'const {const} = {{']
    names = {}
    for folder in folders:
        data = build(folder, species)
        names[folder] = set(data)
        out.append(f'  "{folder}": {{')
        for name, m in data.items():
            out.append(f'    "{name}": {{ ' + ', '.join(f'"{k}": {number(v)}' for k, v in m.items()) + ' },')
        out.append('  },')
        print(f'{folder}: {len(data)}장')
    path.write_text('\n'.join(out) + '\n};\n', encoding='utf-8')
    return names


def main():
    text = (ROOT / 'pokemon_data.js').read_text(encoding='utf-8')
    rows = re.findall(r'^\s*"([\w-]+)":\s*\{([^}]*)\}', text, re.M)
    field = lambda row, key: re.search(rf'"{key}":\s*"([^"]*)"', row).group(1)
    species = {i: field(row, 'species') for i, row in rows}
    category = {i: field(row, 'category') for i, row in rows}

    names = {}
    for side, const in (('front', 'SPRITE_OFFSETS'), ('back', 'BACK_SPRITE_OFFSETS')):
        folders = [side + suffix + shiny for suffix in CATEGORY_SUFFIX.values() for shiny in ('', '_shiny')]
        names.update(write(ROOT / f'pokemon_{side}_sprite_offsets_data.js', const, folders, species))
    for suffix in CATEGORY_SUFFIX.values():
        for shiny in ('', '_shiny'):
            folder = 'icon' + suffix + shiny
            names[folder] = {p.stem for p in (SPRITES / folder).glob('*.png')}

    problems = []
    for folder, have in names.items():
        suffix = re.sub(r'^(front|back|icon)|_shiny$', '', folder)
        want = {i for i, c in category.items() if CATEGORY_SUFFIX.get(c, '') == suffix}
        problems += [f'그림 없음: {folder}/{i}.png' for i in sorted(want - have, key=id_order)]
        problems += [f'pokemon_data.js에 정보 없음: {i} ({folder})' for i in sorted(have - want, key=id_order)]
    print('\n'.join(problems[:40]) if problems else '빠진 그림·정보 없음')
    if len(problems) > 40:
        print(f'… 외 {len(problems) - 40}건')


if __name__ == '__main__':
    main()
