# tinyasr (vendored)

- 원본: https://github.com/dkaraush/tinyasr
- 커밋: `c2e03f26442ab2e4b9e14c3919a85eede2f86d84` (2026-12-29)
- 라이선스: Apache License 2.0 (`LICENSE`)
- TIP v1.42.0 이 한국어 음성 인식을 tinyasr 로 바꾸면서, 원본 저장소가 모델 파일(약 1.4GB)까지 담고 있어
  git 의존성으로 받으면 너무 크므로 `src/`·`include/`·`Cargo.toml`·`LICENSE`·`README.md` 만 그대로 넣었다.
  코드는 고치지 않았다(순수 Rust, 외부 의존성 없음, edition 2024 → Rust 1.85 이상).
- 모델 파일은 앱에 넣지 않고 사용자가 버튼을 누를 때 HuggingFace(TelegramMessenger/TinyASR)에서 받는다.
