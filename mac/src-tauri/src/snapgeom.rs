// TIP · 창 분할 좌표 계산 (v1.33.0)
//
// Rectangle 식 레이아웃 23종의 목표 사각형을 계산하는 **순수 함수**만 둔다.
// macOS API(AXUIElement·NSScreen)를 부르지 않으므로 `cargo test` 로 좌표를 검증할 수 있고,
// 리눅스에서도 이 파일 하나만 `rustc --test` 로 돌려 확인할 수 있다.
//
// 좌표계는 macOS 접근성(AX) 표준을 따른다 — 화면 왼쪽 위가 원점, y 는 아래로 증가.
// 화면들이 이어 붙은 가상 화면 전체를 기준으로 하고, 각 화면의 '쓸 수 있는 영역'
// (visibleFrame: 메뉴 막대·Dock 제외)을 넘겨받아 그 안에서만 계산한다.
//
// 틈·겹침 방지: 경계를 한 번만 반올림해 두고 각 조각의 폭은 '경계의 차'로 낸다.
// 그래서 3분할 세 조각을 붙이면 정확히 원래 폭이 되고, 2:1 분할도 1픽셀 틈이 생기지 않는다.

/// 화면 위의 사각형 — 점(point, 논리 좌표).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Rect {
    pub const fn new(x: f64, y: f64, w: f64, h: f64) -> Self {
        Rect { x, y, w, h }
    }

    pub fn right(&self) -> f64 {
        self.x + self.w
    }

    pub fn bottom(&self) -> f64 {
        self.y + self.h
    }

    pub fn center(&self) -> (f64, f64) {
        (self.x + self.w / 2.0, self.y + self.h / 2.0)
    }

    pub fn area(&self) -> f64 {
        self.w.max(0.0) * self.h.max(0.0)
    }

    /// 같은 자리인지 — tolerance(pt) 안이면 같은 것으로 본다(창이 1~2pt 어긋나는 일이 흔하다).
    pub fn approx(&self, other: &Rect, tolerance: f64) -> bool {
        (self.x - other.x).abs() <= tolerance
            && (self.y - other.y).abs() <= tolerance
            && (self.w - other.w).abs() <= tolerance
            && (self.h - other.h).abs() <= tolerance
    }

    /// 크기는 그대로 두고 영역 안으로 밀어 넣는다(가운데 목표가 화면 밖일 때).
    pub fn clamped_into(&self, area: &Rect) -> Rect {
        let w = self.w.min(area.w);
        let h = self.h.min(area.h);
        let x = self.x.clamp(area.x, (area.right() - w).max(area.x));
        let y = self.y.clamp(area.y, (area.bottom() - h).max(area.y));
        Rect::new(x.round(), y.round(), w.round(), h.round())
    }
}

/// 화면 영역의 경계값 — 한 번만 반올림해 모든 조각이 같은 경계를 쓴다.
pub struct Edges {
    pub left: f64,
    pub mid_x: f64,
    pub right: f64,
    pub third_a: f64,
    pub third_b: f64,
    pub top: f64,
    pub mid_y: f64,
    pub bottom: f64,
}

pub fn edges(area: Rect) -> Edges {
    Edges {
        left: area.x.round(),
        mid_x: (area.x + area.w / 2.0).round(),
        right: (area.x + area.w).round(),
        third_a: (area.x + area.w / 3.0).round(),
        third_b: (area.x + area.w * 2.0 / 3.0).round(),
        top: area.y.round(),
        mid_y: (area.y + area.h / 2.0).round(),
        bottom: (area.y + area.h).round(),
    }
}

/// 기본 배치의 이름표 — 메뉴·README·시험(tools/v133-e2e.mjs)이 같은 값을 쓴다.
/// (id, 화면에 보일 이름) — 순서가 메뉴 막대 드롭다운의 순서다.
pub const LAYOUTS: &[(&str, &str)] = &[
    ("left", "왼쪽 절반"),
    ("right", "오른쪽 절반"),
    ("top", "위쪽 절반"),
    ("bottom", "아래쪽 절반"),
    ("first-third", "왼쪽 1/3"),
    ("center-third", "가운데 1/3"),
    ("last-third", "오른쪽 1/3"),
    ("left-two-thirds", "왼쪽 2/3"),
    ("right-third", "오른쪽 1/3"),
    ("left-third", "왼쪽 1/3"),
    ("right-two-thirds", "오른쪽 2/3"),
    ("corner-top-left", "왼쪽 위"),
    ("corner-top-right", "오른쪽 위"),
    ("corner-bottom-left", "왼쪽 아래"),
    ("corner-bottom-right", "오른쪽 아래"),
    ("max", "최대화"),
    ("center", "가운데 75%"),
    ("center-keep", "정중앙(크기 유지)"),
    ("next-monitor", "다음 모니터로"),
    ("prev-monitor", "이전 모니터로"),
    ("wider", "10% 넓히기"),
    ("narrower", "10% 좁히기"),
    ("restore", "되돌리기"),
];

/// 가운데 배치의 크기 비율(v1.33.0 — 70% → 75%).
pub const CENTER_RATIO: f64 = 0.75;
/// 크기 미세 조절 한 걸음 — 화면(visibleFrame)의 10%.
pub const STEP_RATIO: f64 = 0.10;
/// 너무 작아지지 않게 하는 하한(pt).
const MIN_W: f64 = 200.0;
const MIN_H: f64 = 120.0;

/// 이름 하나가 기본 배치인지.
pub fn is_layout(id: &str) -> bool {
    LAYOUTS.iter().any(|(name, _)| *name == id)
}

/// 기본 배치의 목표 사각형. 모니터 이동·되돌리기는 화면 목록·기록이 필요해 여기서 다루지 않는다
/// (capture.rs 의 snap 이 그 두 가지만 따로 계산한다).
/// `current` 는 지금 창 사각형 — '정중앙(크기 유지)' 과 크기 미세 조절이 쓴다.
pub fn layout_frame(id: &str, area: Rect, current: Option<Rect>) -> Option<Rect> {
    let e = edges(area);
    let (aw, ah) = (e.right - e.left, e.bottom - e.top);

    let frame = match id {
        "left" => Rect::new(e.left, e.top, e.mid_x - e.left, ah),
        "right" => Rect::new(e.mid_x, e.top, e.right - e.mid_x, ah),
        "top" => Rect::new(e.left, e.top, aw, e.mid_y - e.top),
        "bottom" => Rect::new(e.left, e.mid_y, aw, e.bottom - e.mid_y),
        "first-third" | "left-third" => Rect::new(e.left, e.top, e.third_a - e.left, ah),
        "center-third" => Rect::new(e.third_a, e.top, e.third_b - e.third_a, ah),
        "last-third" | "right-third" => Rect::new(e.third_b, e.top, e.right - e.third_b, ah),
        "left-two-thirds" => Rect::new(e.left, e.top, e.third_b - e.left, ah),
        "right-two-thirds" => Rect::new(e.third_a, e.top, e.right - e.third_a, ah),
        "corner-top-left" => Rect::new(e.left, e.top, e.mid_x - e.left, e.mid_y - e.top),
        "corner-top-right" => Rect::new(e.mid_x, e.top, e.right - e.mid_x, e.mid_y - e.top),
        "corner-bottom-left" => Rect::new(e.left, e.mid_y, e.mid_x - e.left, e.bottom - e.mid_y),
        "corner-bottom-right" => Rect::new(e.mid_x, e.mid_y, e.right - e.mid_x, e.bottom - e.mid_y),
        "max" => Rect::new(e.left, e.top, aw, ah),
        "center" => {
            let w = (aw * CENTER_RATIO).round();
            let h = (ah * CENTER_RATIO).round();
            Rect::new(
                (area.x + (aw - w) / 2.0).round(),
                (area.y + (ah - h) / 2.0).round(),
                w,
                h,
            )
        }
        "center-keep" => {
            let cur = current?;
            Rect::new(0.0, 0.0, cur.w.round(), cur.h.round()).centered_in(&area)
        }
        "wider" => scale_around_center(current?, area, STEP_RATIO),
        "narrower" => scale_around_center(current?, area, -STEP_RATIO),
        _ => return None,
    };
    Some(frame)
}

impl Rect {
    /// 같은 크기로 영역 가운데에 놓는다(영역보다 크면 영역 크기로 줄인다).
    fn centered_in(&self, area: &Rect) -> Rect {
        let w = self.w.min(area.w).round();
        let h = self.h.min(area.h).round();
        Rect::new(
            (area.x + (area.w - w) / 2.0).round(),
            (area.y + (area.h - h) / 2.0).round(),
            w,
            h,
        )
    }
}

/// 지금 크기에서 화면의 10% 만큼 넓히거나(+/−) 좁힌다. 가운데를 붙들고, 영역 밖으로는 못 나간다.
pub fn scale_around_center(current: Rect, area: Rect, ratio: f64) -> Rect {
    let dw = (area.w * ratio).round();
    let dh = (area.h * ratio).round();
    let min_w = MIN_W.min(area.w);
    let min_h = MIN_H.min(area.h);
    let w = (current.w + dw).clamp(min_w, area.w).round();
    let h = (current.h + dh).clamp(min_h, area.h).round();
    let (cx, cy) = current.center();
    Rect::new((cx - w / 2.0).round(), (cy - h / 2.0).round(), w, h).clamped_into(&area)
}

/// 창을 다른 모니터로 옮긴다 — 지금 화면 안에서 차지한 비율(위치·크기)을 그대로 옮긴다.
/// 화면마다 메뉴 막대·Dock 크기가 달라도 '오른쪽 절반' 같은 자리를 유지한다.
pub fn move_between(from: Rect, to: Rect, window: Rect) -> Rect {
    if from.w <= 0.0 || from.h <= 0.0 {
        return window.centered_in(&to);
    }
    let rx = ((window.x - from.x) / from.w).clamp(0.0, 1.0);
    let ry = ((window.y - from.y) / from.h).clamp(0.0, 1.0);
    let rw = (window.w / from.w).clamp(0.0, 1.0);
    let rh = (window.h / from.h).clamp(0.0, 1.0);

    let w = (to.w * rw).clamp(MIN_W.min(to.w), to.w).round();
    let h = (to.h * rh).clamp(MIN_H.min(to.h), to.h).round();
    let x = (to.x + (to.w - w) * rx).round();
    let y = (to.y + (to.h - h) * ry).round();
    Rect::new(x, y, w, h).clamped_into(&to)
}

/// 창 가운데가 들어 있는 화면 — 없으면 그 창과 가장 많이 겹치는 화면, 그것도 없으면 첫 화면.
pub fn screen_index_for(areas: &[Rect], window: Rect) -> usize {
    if areas.is_empty() {
        return 0;
    }
    let (cx, cy) = window.center();
    if let Some(index) = areas
        .iter()
        .position(|area| cx >= area.x && cx < area.right() && cy >= area.y && cy < area.bottom())
    {
        return index;
    }
    let mut best = (0usize, -1.0);
    for (index, area) in areas.iter().enumerate() {
        let overlap_w = (window.right().min(area.right()) - window.x.max(area.x)).max(0.0);
        let overlap_h = (window.bottom().min(area.bottom()) - window.y.max(area.y)).max(0.0);
        let overlap = overlap_w * overlap_h;
        if overlap > best.1 {
            best = (index, overlap);
        }
    }
    best.0
}

/// 모니터 고리 순서 — 왼쪽에서 오른쪽, 같은 x 면 위에서 아래로.
pub fn screen_order(areas: &[Rect]) -> Vec<usize> {
    let mut order: Vec<usize> = (0..areas.len()).collect();
    order.sort_by(|a, b| {
        let (a, b) = (&areas[*a], &areas[*b]);
        a.x.partial_cmp(&b.x)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal))
    });
    order
}

/// 다음/이전 모니터의 자리 — 화면이 하나뿐이면 같은 화면(그대로 둔다).
pub fn neighbor_screen(areas: &[Rect], current: usize, forward: bool) -> usize {
    let count = areas.len();
    if count <= 1 {
        return current;
    }
    let order = screen_order(areas);
    let Some(pos) = order.iter().position(|index| *index == current) else {
        return current;
    };
    let step = if forward { 1 } else { count - 1 };
    order[(pos + step) % count]
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 흔한 MacBook 화면 — 메뉴 막대 25pt 를 뺀 1440×875.
    fn laptop() -> Rect {
        Rect::new(0.0, 25.0, 1440.0, 875.0)
    }

    fn frame(id: &str, area: Rect) -> Rect {
        layout_frame(id, area, Some(Rect::new(300.0, 300.0, 800.0, 600.0)))
            .unwrap_or_else(|| panic!("{} 배치를 계산하지 못했습니다", id))
    }

    #[test]
    fn halves_tile_the_area_without_gap() {
        let area = laptop();
        let left = frame("left", area);
        let right = frame("right", area);
        assert_eq!(left.x, 0.0);
        assert_eq!(left.w, 720.0);
        assert_eq!(right.x, 720.0);
        assert_eq!(right.right(), area.right());
        assert_eq!(left.h, area.h);
        assert_eq!(left.y, area.y);
        assert_eq!(left.right(), right.x, "좌·우 절반 사이에 틈이 없다");

        let top = frame("top", area);
        let bottom = frame("bottom", area);
        assert_eq!(top.h, 438.0);
        assert_eq!(top.bottom(), bottom.y);
        assert_eq!(bottom.bottom(), area.bottom());
    }

    #[test]
    fn thirds_tile_the_area_without_gap() {
        let area = laptop();
        let parts = ["first-third", "center-third", "last-third"].map(|id| frame(id, area));
        assert_eq!(parts[0].x, area.x);
        assert_eq!(parts[0].right(), parts[1].x);
        assert_eq!(parts[1].right(), parts[2].x);
        assert_eq!(parts[2].right(), area.right());
        assert_eq!(parts[1].w, 480.0);
        assert!(parts.iter().all(|part| part.h == area.h));
        // 폭의 합이 곧 화면 폭 — 반올림이 겹치거나 비지 않는다.
        let sum: f64 = parts.iter().map(|part| part.w).sum();
        assert_eq!(sum, area.w);
    }

    #[test]
    fn two_to_one_and_one_to_two_tile() {
        let area = laptop();
        let left_two = frame("left-two-thirds", area);
        let right_one = frame("right-third", area);
        assert_eq!(left_two.w, 960.0);
        assert_eq!(left_two.right(), right_one.x);
        assert_eq!(right_one.right(), area.right());
        assert_eq!(right_one.w, 480.0);

        let left_one = frame("left-third", area);
        let right_two = frame("right-two-thirds", area);
        assert_eq!(left_one.w, 480.0);
        assert_eq!(left_one.right(), right_two.x);
        assert_eq!(right_two.w, 960.0);
        assert_eq!(right_two.right(), area.right());
    }

    #[test]
    fn thirds_aliases_match() {
        let area = laptop();
        assert_eq!(frame("first-third", area), frame("left-third", area));
        assert_eq!(frame("last-third", area), frame("right-third", area));
    }

    #[test]
    fn corners_are_quarters() {
        let area = laptop();
        let tl = frame("corner-top-left", area);
        let tr = frame("corner-top-right", area);
        let bl = frame("corner-bottom-left", area);
        let br = frame("corner-bottom-right", area);
        assert_eq!((tl.x, tl.y, tl.w, tl.h), (0.0, 25.0, 720.0, 438.0));
        assert_eq!(tr.x, 720.0);
        assert_eq!(tr.w, 720.0);
        assert_eq!(bl.y, 463.0);
        assert_eq!(bl.h, 437.0);
        assert_eq!(tl.right(), tr.x);
        assert_eq!(tl.bottom(), bl.y);
        assert_eq!(br.bottom(), area.bottom());
        assert_eq!(br.right(), area.right());
        // 네 조각 면적의 합 = 화면 면적(틈·겹침 0).
        let sum = tl.area() + tr.area() + bl.area() + br.area();
        assert_eq!(sum, area.area());
    }

    #[test]
    fn max_fills_the_area() {
        let area = laptop();
        let max = frame("max", area);
        assert_eq!(max.x, area.x);
        assert_eq!(max.y, area.y);
        assert_eq!(max.right(), area.right());
        assert_eq!(max.bottom(), area.bottom());
    }

    #[test]
    fn center_is_75_percent_and_centered() {
        let area = laptop();
        let center = frame("center", area);
        assert_eq!(center.w, 1080.0);
        assert_eq!(center.h, 656.0);
        assert_eq!(center.x, 180.0);
        // 위아래 여백이 같다(반올림 0.5 안).
        let top_gap = center.y - area.y;
        let bottom_gap = area.bottom() - center.bottom();
        assert!((top_gap - bottom_gap).abs() <= 1.0, "{top_gap} vs {bottom_gap}");
    }

    #[test]
    fn center_keep_keeps_current_size() {
        let area = laptop();
        let current = Rect::new(10.0, 900.0, 640.0, 480.0);
        let keep = layout_frame("center-keep", area, Some(current)).unwrap();
        assert_eq!(keep.w, 640.0);
        assert_eq!(keep.h, 480.0);
        assert_eq!(keep.x, 400.0);
        assert_eq!(keep.y, (25.0f64 + (875.0 - 480.0) / 2.0).round());
        // 화면보다 큰 창은 화면 크기로 줄인다.
        let huge = layout_frame("center-keep", area, Some(Rect::new(0.0, 0.0, 3000.0, 2000.0))).unwrap();
        assert_eq!((huge.w, huge.h), (area.w, area.h));
    }

    #[test]
    fn wider_and_narrower_step_by_ten_percent_of_screen() {
        let area = laptop();
        let base = Rect::new(300.0, 200.0, 600.0, 400.0);
        let wider = layout_frame("wider", area, Some(base)).unwrap();
        assert_eq!(wider.w, 744.0);
        assert_eq!(wider.h, 488.0);
        // 가운데를 붙든다.
        assert_eq!(wider.center(), base.center());
        let narrower = layout_frame("narrower", area, Some(base)).unwrap();
        assert_eq!(narrower.w, 456.0);
        assert_eq!(narrower.h, 312.0);
        assert_eq!(narrower.center(), base.center());
    }

    #[test]
    fn wider_never_leaves_the_screen() {
        let area = laptop();
        let big = Rect::new(-40.0, 20.0, 1400.0, 860.0);
        let wider = layout_frame("wider", area, Some(big)).unwrap();
        assert!(wider.x >= area.x - 1.0, "왼쪽으로 삐져나가지 않는다: {}", wider.x);
        assert!(wider.right() <= area.right() + 1.0);
        assert!(wider.bottom() <= area.bottom() + 1.0);
        assert!(wider.w <= area.w);
    }

    #[test]
    fn narrower_has_a_floor() {
        let area = laptop();
        let tiny = Rect::new(500.0, 400.0, 210.0, 130.0);
        let narrower = layout_frame("narrower", area, Some(tiny)).unwrap();
        assert_eq!((narrower.w, narrower.h), (MIN_W, MIN_H));
    }

    #[test]
    fn monitor_move_keeps_the_ratio() {
        let left = Rect::new(0.0, 25.0, 1440.0, 875.0);
        let right = Rect::new(1440.0, 0.0, 1920.0, 1080.0);
        // 오른쪽 절반 창을 오른쪽 모니터로 — 다시 오른쪽 절반.
        let window = Rect::new(720.0, 25.0, 720.0, 875.0);
        let moved = move_between(left, right, window);
        assert_eq!(moved.x, 1920.0);
        assert_eq!(moved.w, 960.0);
        assert_eq!(moved.y, 0.0);
        assert_eq!(moved.h, 1080.0);
        // 가운데 작은 창은 새 화면의 같은 비율 자리로.
        let small = Rect::new(360.0, 300.0, 360.0, 300.0);
        let moved_small = move_between(left, right, small);
        assert_eq!(moved_small.w, 480.0);
        assert_eq!(moved_small.h, 370.0);
        assert_eq!(moved_small.x, 1800.0);
        assert!(moved_small.y >= right.y);
    }

    #[test]
    fn monitor_move_from_different_bars() {
        // 위 화면은 메뉴 막대가 없고(0), 아래 화면은 25pt — 비율로 옮기므로 딱 붙는다.
        let top = Rect::new(0.0, 0.0, 1920.0, 1080.0);
        let below = Rect::new(0.0, 1080.0, 1920.0, 1080.0);
        let full = top;
        let moved = move_between(top, below, full);
        assert_eq!(moved.y, below.y);
        assert_eq!(moved.h, below.h);
        assert_eq!(moved.w, below.w);
    }

    #[test]
    fn screen_pick_and_order() {
        let areas = [
            Rect::new(1440.0, 0.0, 1920.0, 1080.0),
            Rect::new(0.0, 25.0, 1440.0, 875.0),
        ];
        // 왼쪽 화면 위 창 → index 1.
        assert_eq!(screen_index_for(&areas, Rect::new(100.0, 100.0, 400.0, 300.0)), 1);
        assert_eq!(screen_index_for(&areas, Rect::new(2000.0, 100.0, 400.0, 300.0)), 0);
        // 화면 밖에 반쯤 걸친 창은 더 많이 겹치는 화면.
        assert_eq!(screen_index_for(&areas, Rect::new(1400.0, 100.0, 400.0, 300.0)), 0);
        assert_eq!(screen_order(&areas), vec![1, 0]);
        assert_eq!(neighbor_screen(&areas, 1, true), 0);
        assert_eq!(neighbor_screen(&areas, 0, true), 1);
        assert_eq!(neighbor_screen(&areas, 1, false), 0);
        // 화면 하나면 그대로.
        assert_eq!(neighbor_screen(&[areas[1]], 0, true), 0);
    }

    #[test]
    fn fractional_areas_stay_whole_points() {
        // Retina 배율이 섞여 visibleFrame 이 0.5 단위로 떨어져도 틈이 없다.
        let area = Rect::new(0.5, 24.5, 1441.0, 875.5);
        let parts = ["first-third", "center-third", "last-third"].map(|id| frame(id, area));
        assert!(parts.iter().all(|part| part.x.fract() == 0.0 && part.w.fract() == 0.0));
        assert_eq!(parts[0].right(), parts[1].x);
        assert_eq!(parts[1].right(), parts[2].x);
        assert_eq!(parts[2].right(), area.right().round());
        let sum: f64 = parts.iter().map(|part| part.w).sum();
        assert_eq!(sum, area.right().round() - area.x.round());
    }

    #[test]
    fn every_default_layout_is_known() {
        let area = laptop();
        for (id, _label) in LAYOUTS {
            if *id == "next-monitor" || *id == "prev-monitor" || *id == "restore" {
                continue;
            }
            assert!(
                layout_frame(id, area, Some(Rect::new(100.0, 100.0, 500.0, 400.0))).is_some(),
                "{} 좌표를 계산하지 못했습니다",
                id
            );
        }
        assert_eq!(LAYOUTS.len(), 23, "기본 배치 23종");
    }

    #[test]
    fn unknown_layout_is_rejected() {
        assert!(layout_frame("nope", laptop(), None).is_none());
        assert!(layout_frame("center-keep", laptop(), None).is_none());
    }
}
