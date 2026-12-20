# 성흔의 잔영 — 흑성 대요새 공성전 (Remnant of Stigma v10 Cloud Studio)

창세기전 1·2 감성의 2.5D 쿼터뷰 대규모 공성 전술 시뮬레이션 RPG(SRPG) 웹 애플리케이션입니다.  
실시간 **72×72 맵 에디터**, **캐릭터 스탯·장비 스튜디오**, **Firebase Firestore(`asia-northeast3`) + Firebase Auth 클라우드 세이브/로드(익명·이메일·Google 로그인)** 를 통합하여 새로고침 시 진행도가 유지되고 PC·모바일 간 커스텀 맵·편성·세이브 슬롯을 동기화할 수 있습니다.

- **라이브 영구 배포 URL**: https://gen-lang-client-0873385758.web.app

## v10 Cloud Studio 신규 시스템

- **실시간 72×72 비주얼 맵 에디터 (`맵` 버튼)**:
  - 72×72 쿼터뷰 캔버스 위에서 직접 지형 고도(`-1` 해자/공허 ~ `4` 왕좌 성소), 계단, 성문 아치, 배치 구역, **성벽·성채 구조물 11종**(성벽 NE/NW, 성채 모서리 망루탑, 흑철 성문 아치, 성문 교각, 흑성 저주 오벨리스크, 성흔 수호 제단, 석주/석상), **파괴 가능 공성 장애물 8종**(목책, 철가시 거마창, 야전 토낭 방벽, 목재 바리케이드, 제국 공성 파비스, 성문 목책문, 연금 화약통 적재, 흑성 결계 수정탑), **공성 병기·야전 본진·성채 프롭 18종**(제국 공성 노포, 공성 투석기, 작전 지도 탁자, 군수 보급 마차, 흑갑 패왕의 옥좌, 전사자의 검무덤, 흑성 철제 감옥대, 바닥 통행 가능 고대 성흔 마법진 등), 그리고 11개 병종 × 11개 분대 적군을 **실제 WebP 스프라이트 썸네일 팔레트**로 보며 배치·지우기 할 수 있습니다.
  - 실시간 경로 연결성 검증(`연결 OK` / `경로 단절`), 30단계 되돌리기(`Ctrl+Z`), 기본 72×72 흑성 맵 초기화, 클라우드 맵 저장/불러오기, JSON 내보내기/가져오기, **[이 맵으로 출진]** 원클릭 플레이를 지원합니다.
- **캐릭터 스탯 · 장비 · 특성 스튜디오 (`캐릭` 버튼 / 상세 모달 `편집`)**:
  - 아군 영웅 9인과 전장의 적군 유닛을 선택해 이름, 갑주 재질(`중갑/가죽/천갑/로브`), 기초 전투력(`HP/ATK/MAG/DEF`), **8대 핵심 스탯(`VIT/STR/DEX/AGI/END/INT/WIL/LUK`, 1~40)**, 3슬롯 장비(`무기/방어구/성유물`), 고유 특성(최대 4개)을 수정할 수 있습니다.
  - 우측 패널에서 `computeUnitDerivedProfile` 기반 파생 계수(물리/마법/정신 감쇄, 관통, 치명, 회피, 피로저항, CT 속도, MV/AP/SP, 부활 턴)의 변경분(`▲/▼`)을 실시간으로 확인하고 전투에 즉시 반영하거나 클라우드 편성 프리셋으로 저장할 수 있습니다.
- **클라우드 세이브/로드 · 자동 저장 · 계정 동기화 (`저장` 버튼)**:
  - **자동 저장(`auto`)**: 출진, 이동, 행동, 턴 시작 및 탭 종료(`pagehide`/`visibilitychange`) 시 즉시 `localStorage` + 디바운스 Firestore에 자동 저장되어 새로고침해도 오프닝 화면의 **`이어하기 (T#)`** 버튼으로 직전 턴·유닛·커스텀 맵을 그대로 복원합니다.
  - **수동 5슬롯(`slot_1`~`slot_5`) + 커스텀 맵 + 캐릭터 프리셋**: 익명 게스트 세션으로 로그인 없이 즉시 클라우드 저장되며, Google 로그인 또는 이메일/비밀번호 로그인·가입 시 기존 게스트 데이터가 안전하게 계정으로 연동되어 PC·모바일 기기 간 동기화됩니다.
  - **Firestore 보안 규칙(`firestore.rules`)**: 모든 문서는 `request.auth.uid == userId` 본인 소유자 전용 격리 + `hasOnly` 엄격 스키마 검증으로 보호됩니다.

## 주요 전술 시스템 (v9 Grand Siege 기반)

- **72×72 비정형 흑성 대성채 & 5단 고저차(`0..4`) · 외곽 해자(`-1`)** + 파괴 가능 공성 장애물(기본 20개 · 8종 배치 지원) + 동적 성벽 투명화(Occlusion).
- **9인 플레이어블 영웅 & 46인 적군(11병과 · 4군단 · 11분대)** + 2단계 군단 지휘 연계(Command Cascade) & 지휘관 처치 시 지휘 붕괴(Command Shatter).
- **본진 부활(`2~5` 라운드) · 사제 복귀 단축(`-1T`) · 2차 쓰러짐 리타이어** + 8대 스탯 & 장비 계수 산출식 모달(`<dialog id="unit-detail-modal">`).
- **클릭 오픈 6각 방사형 메뉴 + `방어/경계` + 250ms 툴팁 + 17종 무기 SVG 커서** + 무수치 공격 예측 카드(`#forecast-card`).

## 폴더 구성

```text
firebase.json                # Firebase Hosting, Firestore (asia-northeast3) & Auth 프로바이더 설정
firestore.rules              # 본인 전용 격리 + strict hasOnly 스키마 검증 Firestore 보안 규칙
firestore.indexes.json       # Firestore 인덱스 설정
src/
  template.html              # 100dvh 전장 셸, 6각 메뉴, 맵 에디터 도크, 캐릭터/저장 <dialog> 모달
  game.js                    # CommonJS 통합 진입점 (combat_v9 + studio_v10)
  engine/
    map_v9.js                # 72×72 흑성 대성채 지형, 해자, 계단, 지하 통로, 8종 파괴 가능 장애물 정의
    stats_v9.js              # 8대 스탯, 46종 장비, 23병과, 25특성, 복합 방어/저항/부활 산출식
    units_v9.js              # 9영웅 + 46적군(11병과·4군단·11분대), 적군 생성 팩토리, 스킬/대화
    combat_v9.js             # 이동/방진벽/고저차/파괴/방어·경계/부활·리타이어/지휘 붕괴/AI
    studio_v10.js            # RLE 맵 직렬화, 에디터 브러시 변이, 캐릭터 오버라이드, 세이브/로드 직렬화
  runtime/
    ui_v9.js                 # 17종 무기 SVG 커서, 클릭 6각 메뉴, 250ms 툴팁, HUD/상세 모달
    cloud_v10.js             # Firebase Modular Web SDK Auth(익명/Google/이메일) + Firestore/로컬 동기화
    studio_ui_v10.js         # 맵 에디터 도크(실시간 WebP 썸네일), 캐릭터 편집 모달, 클라우드 저장/계정 모달
    canvas_v9.js             # 72×72 컬링 캔버스 렌더러, 맵 에디터 페인팅, 바닥 마법진 패스, 오디오/입력
assets/
  bundle_payload.json        # 47개 내장 WebP 스프라이트·초상화·컷인 데이터
public/
  index.html                 # 빌드된 단일 HTML 실행본 (Firebase Hosting 배포 대상)
  assets/                    # 외부 WebP 에셋 121개 (총 168개) + v9 영웅·적군 / v10 로어 프롭 매니페스트
scripts/
  process_v10_props.py       # v10 로어 친화 배치용 에셋 16종 알파 컷아웃·발 앵커·WebP 변환 파이프라인
  bundle_artifact.py         # v10 엔진·매니페스트·런타임 -> public/index.html 단일 번들 빌드
  test_logic.js              # v9/v10 맵·전투·에셋(168 WebP)·스튜디오·세이브/로드·Firestore 스키마 회귀 테스트
```

## 빌드 및 테스트

```bash
# 1. 단일 HTML 번들 생성 (public/index.html)
python3 scripts/bundle_artifact.py

# 2. v10 로직·에셋·에디터·세이브/로드·Firestore 스키마 종합 회귀 테스트 실행
node scripts/test_logic.js
```
