#!/usr/bin/env python3
"""TIP · 메뉴 막대 모듈 아이콘 7종 만들기 (v1.33.0)

    python3 tools/make-menubar-icons.py

mac/src-tauri/icons/menubar/*.png — 44×44(=22pt @2x) 검은 실루엣 + 투명 배경.
macOS 템플릿 이미지(icon_as_template)라 라이트·다크 메뉴 막대에서 색이 알아서 바뀐다.
4배로 크게 그린 뒤 줄여(LANCZOS) 가장자리를 부드럽게 만든다.
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "mac" / "src-tauri" / "icons" / "menubar"
SIZE = 44          # 최종 픽셀(22pt @2x)
SCALE = 8          # 그릴 때 배율
INK = (0, 0, 0, 255)


def canvas():
    image = Image.new("RGBA", (SIZE * SCALE, SIZE * SCALE), (0, 0, 0, 0))
    return image, ImageDraw.Draw(image)


def px(value):
    """pt 좌표 → 그리는 픽셀 좌표(44 기준 0~44)."""
    return value * SCALE


def rounded(draw, box, radius, width):
    x0, y0, x1, y1 = [px(v) for v in box]
    draw.rounded_rectangle([x0, y0, x1, y1], radius=int(px(radius)), outline=INK, width=max(1, int(px(width))))


def line(draw, points, width):
    draw.line([(px(x), px(y)) for x, y in points], fill=INK, width=max(1, int(px(width))), joint="curve")


def dot(draw, cx, cy, r):
    draw.ellipse([px(cx - r), px(cy - r), px(cx + r), px(cy + r)], fill=INK)


def snap():
    """창 분할 — 사각 창 테두리 + 세로·가로 나눔선."""
    image, draw = canvas()
    rounded(draw, (5, 8, 39, 36), 4, 2.6)
    line(draw, [(22, 8.5), (22, 35.5)], 2.2)
    line(draw, [(5.5, 22), (38.5, 22)], 2.2)
    return image


def calendar():
    """캘린더 — 위 고리 두 개 + 머리 띠 + 날짜 점."""
    image, draw = canvas()
    rounded(draw, (6, 8, 38, 38), 5, 2.6)
    line(draw, [(6.5, 16.5), (37.5, 16.5)], 2.2)
    line(draw, [(14, 5), (14, 11)], 2.8)
    line(draw, [(30, 5), (30, 11)], 2.8)
    for cx in (14, 22, 30):
        for cy in (23.5, 30.5):
            dot(draw, cx, cy, 1.9)
    return image


def clipboard():
    """클립보드 — 판 + 위 집게 + 글줄."""
    image, draw = canvas()
    rounded(draw, (8, 7, 36, 38), 4, 2.6)
    rounded(draw, (16, 4, 28, 11), 2.5, 2.4)
    line(draw, [(14, 19), (30, 19)], 2.2)
    line(draw, [(14, 25.5), (30, 25.5)], 2.2)
    line(draw, [(14, 32), (24, 32)], 2.2)
    return image


def snippets():
    """스니펫 — 접힌 쪽지 + 글줄."""
    image, draw = canvas()
    line(draw, [(9, 13), (9, 6), (30, 6), (37, 13), (37, 38), (9, 38), (9, 13)], 2.6)
    line(draw, [(30, 6), (30, 14), (37, 14)], 2.4)
    line(draw, [(15, 21), (31, 21)], 2.2)
    line(draw, [(15, 27), (31, 27)], 2.2)
    line(draw, [(15, 33), (25, 33)], 2.2)
    return image


def timer():
    """타이머 — 둥근 시계 + 바늘 + 위 꼭지."""
    image, draw = canvas()
    draw.ellipse([px(7), px(11), px(37), px(41)], outline=INK, width=int(px(2.6)))
    line(draw, [(22, 15), (22, 26), (29, 30)], 2.4)
    line(draw, [(18, 4), (26, 4)], 2.8)
    line(draw, [(22, 4), (22, 11)], 2.8)
    return image


def voice():
    """녹음 — 마이크 + 받침."""
    image, draw = canvas()
    rounded(draw, (17, 4, 27, 26), 5, 2.6)
    draw.arc([px(10), px(14), px(34), px(34)], start=0, end=180, fill=INK, width=int(px(2.6)))
    line(draw, [(22, 34), (22, 40)], 2.6)
    line(draw, [(16, 40), (28, 40)], 2.6)
    return image


def shelf():
    """임시 보관함 — 서랍(위가 열린 상자) + 손잡이."""
    image, draw = canvas()
    line(draw, [(6, 14), (6, 36), (38, 36), (38, 14)], 2.6)
    line(draw, [(6, 14), (12, 7), (32, 7), (38, 14)], 2.4)
    line(draw, [(15, 23), (29, 23)], 2.8)
    return image


def monitor():
    """시스템 모니터 — 화면 + 안의 막대 그래프 + 받침 (v1.34.0)."""
    image, draw = canvas()
    rounded(draw, (5, 7, 39, 31), 4, 2.6)
    for x, top in ((12.5, 22), (19, 18), (25.5, 20.5), (32, 16)):
        line(draw, [(x, 26.5), (x, top)], 2.4)
    line(draw, [(17, 36), (27, 36)], 2.6)
    line(draw, [(22, 31), (22, 36)], 2.4)
    return image


ICONS = {
    "snap": snap,
    "calendar": calendar,
    "clipboard": clipboard,
    "snippets": snippets,
    "timer": timer,
    "voice": voice,
    "shelf": shelf,
    "monitor": monitor,
}


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, draw_icon in ICONS.items():
        image = draw_icon().resize((SIZE, SIZE), Image.LANCZOS)
        path = OUT / f"{name}.png"
        image.save(path)
        print(f"{path}  {image.size[0]}×{image.size[1]}")


if __name__ == "__main__":
    main()
