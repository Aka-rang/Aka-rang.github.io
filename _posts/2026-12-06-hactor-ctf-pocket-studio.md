---
section: ctf
description: "Android 오디오 처리 엔진의 그래프 컴파일부터 네이티브 객체 수명과 앱 간 권한 검사까지 살펴본다."
title: "Pocket Studio"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, pwn]
tags: [writeup, hactor-ctf, pwn]
ctf_event: "2026 HACTOR CTF"
challenge: "Pocket Studio"
challenge_category: "Pwn / Android"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/pocket-studio.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Pocket Studio
- **분야:** Pwn / Android
- **환경:** 배정된 Gateway TCP 서비스, KVM 가능 Linux/WSL2 Android 에뮬레이터 로컬 환경
- **제공 파일:** `Pocket-Studio-PWN-03-Android-v4-candidate.zip` (Target/Gateway
  release APK, `local.py`, `client.py`, 정상 PST6/RGS6/automation sample, 환경·체크섬
  파일)
- **플래그 형식:** `HACTOR{32자리 소문자 16진수}`

> Pocket Studio의 새 오디오 처리 엔진이 안정 채널에 배포되었습니다. 배포 이후 일부 작업
> 결과가 예상과 다르게 반환된다는 보고가 들어왔습니다.
>
> 제공된 파일을 분석해 플래그를 획득하세요.

## 요약

이 문제는 Android Gateway APK의 graph compiler와 Target APK의 native lifetime 계층, Java
signer, Binder 정책 경계를 한 번씩 건너는 다단계 Android Pwn이다.

핵심은 RGS6 graph를 새로 구성해 compiler의 독립적인 두 proof bug를 동시에 일으키는
것이다. 이로 인해 Meter와 Route의 `BorrowedView`가 retain도 relocation observer도 없는
stale snapshot으로 남는다. 분리된 두 arena를 정확한 개수만큼 그루밍하여:

1. Meter stale read로 세션별 `releaseIndex`/`releaseGenerationLow`를 복원한다.
2. Route stale write로 GrantDraft의 4바이트 tuple을 교체한다.
3. native low16 finalizer와 정상 Java HMAC signer를 이용해 유효한 scope-4 grant를 만든다.
4. Gateway의 preview/release grant 신원 혼동을 통해 Target의 private `release.profile`을 읽는다.

`solve.py`는 Gateway의 공개 JSON-line interface만 쓴다. ADB, Frida, private file 접근,
PLN6/PFD 직접 주입, 고정 release tuple, 출제자 seed는 사용하지 않는다.

## 실행

Python 3.10 이상이며, 참가자 ZIP을 이 디렉터리 옆의 `player/`에 풀었다고
가정하면:

```bash
(cd player && python3 local.py start)
python3 solve.py --host 127.0.0.1 --port 47080
(cd player && python3 local.py stop)
```

원격 인스턴스의 public proxy는 토큰 선행을 요구한다.

```bash
python3 solve.py --host HOST --port PORT --token <32-hex>
# 또는 HACTOR_TCP_TOKEN=<32-hex> 환경 변수 사용
```

성공 시 `solve.py`는 Target이 반환한 profile을 UTF-8로 출력하며, 그 안에 현재
인스턴스의 `HACTOR{...}`가 있다. `--project FILE`로 참가자 샘플 PST6를 직접
쓸 수 있고, 생략하면 `make_samples_v45.py`의 공개 정상 project를 메모리에서
만든다.

## 1. APK에서 공개 계약 복원

Gateway APK를 JADX/Ghidra로 보면 TCP JSON dispatcher가 Target에 하나의 native transaction을
넘긴다. 주요 operation은 다음과 같다.

| op | 역할 |
|---:|---|
| 0 | 버전/상태 |
| 1 | PST6 project open, session·preview grant 반환 |
| 2 | RGS6 compile 후 read-only PLN6 PFD를 Target에 ingest |
| 3 | graph output freeze |
| 4 | bundle close |
| 5 | MeterTap/RouteAutomation groom object 생성 |
| 6–7 | Meter compaction/publish 후 stale sample |
| 8–9 | Route export 준비 후 4바이트 typed setter |
| 10 | Target Java signer를 통한 grant finalization |
| 11 | signed grant로 release asset 열기 |

정상 sample에서 다음 바이너리 형식을 확인할 수 있다.

- PST6: 24바이트 header + 12바이트 track table
- RGS6: 48바이트 header + block(16) + edge(12) + value(20) + operand(8)
- GNT6: 32바이트 header + HMAC-SHA256의 앞 16바이트

RGS6의 body FNV-1a, table offset, 참조, edge/lane 관계를 모두 정확히 맞춰야 Gateway가
compiler에 보낸다. 배포 sample은 정상 diamond이므로 몇 field만 수정해서는 공격
graph를 만들 수 없다.

## 2. dual-proof graph

공격 graph의 block 구조는 다음과 같다.

```text
Entry ─┬→ Owner ─┬→ LoopL ─┬→ LoopR ──┐
       │          └→ Bypass │    ↑       │
       └→ View ────────┘    │       │
                               └→ Exit → End
```

실제 source block order는 다음처럼 RPO와 다르게 둔다.

```text
Owner, View, Entry, Bypass, LoopR, LoopL, Exit, End
```

그리고 값 table에 다음 요소를 같이 넣는다.

- Owner의 두 Pin
- View와 Bypass의 동일한 Slice expression
- Bypass Slice 앞의 Forward
- LoopL/LoopR의 두 진입점 SCC와 critical exit
- Exit의 Bypass/LoopR/LoopL 3-way RegionPhi
- RegionPhi를 받는 Meter/Route Capture 두 개

첫 번째 compiler 오류는 SCC critical-edge normalization 전후의 edge identity를 섞는다.
stale edge map이 RegionPhi의 bypass lane을 다른 edge의 Pin cache와 연결해
`retainProof=Owned`를 만든다.

두 번째 오류는 Forward 제거·equal-Slice GVN·dense renumber 후에도 relocation cache가
예전 value ordinal을 쓰는 것이다. stable Pin의 cache entry와 canonical Borrowed Slice의
dense id가 충돌해 `relocationProof=Stable`이 된다.

취약한 compiler가 두 Capture에 만드는 결과는:

```text
runtime = Borrowed
retain proof = Owned
relocation proof = Stable
```

실제 runtime object는 Borrowed인데 retain proof를 믿고 refcount를 잡지 않고, relocation proof를
믿고 observer도 등록하지 않는다. 하나의 compiler bug만 일으키면 retain되거나
observer가 stale view를 무효화하므로 두 오류가 모두 필요하다.

## 3. stale snapshot 두 개

op 1로 project를 열어 session, preview grant, preview nonce, public slot을 얻는다. op 2로
직접 인코딩한 dual RGS6를 compile/ingest한 후 op 3을 Meter output과 Route output에 각각
호출한다.

```text
meter_snapshot = freeze(bundle, 0x4011)
route_snapshot = freeze(bundle, 0x4012)
close(bundle)
```

bundle을 닫으면 두 원본 cell이 각 arena의 quarantine로 돌아가지만 snapshot은 raw 포인터를
계속 들고 있다. Meter와 Route는 storage, permutation, serial이 서로 다른 arena이므로
한쪽의 allocation으로 다른 쪽을 그루밍할 수 없다.

## 4. Meter stale read

Meter arena의 quarantine delay는 4이다. 유효한 guard를 가진 MeterTap을 정확히 5개
생성한 뒤 op 6으로 compaction/publish하면 예전 cell 주소에 DirectoryMirror가 놓인다.
stale Meter snapshot으로 op 7을 호출하면 임의 메모리가 아니라 그 object의 `+8`에
있는 인코딩된 64비트 하나만 읽힌다.

평문 구조는:

```text
low32  = releaseIndex | (releaseGenerationLow << 16)
high32 = checksum(low32, projectDigest, sourceDigest, Meter logicalId)
```

인코딩은 preview nonce, graph digest, track count, Meter logical ID로 계산한 mask와 rotation이다.
`decode_release_edge()`가 역회전·XOR 후 high32 checksum을 검증한다. checksum이 틀리거나
index가 0이면 공격을 중단하므로 값을 추측하지 않는다.

## 5. Route stale write

Route arena의 quarantine delay는 5이다. RouteAutomation 6개를 만들고 op 8로 export를
준비하면 compaction 후 예전 stale 주소에 GrantDraft가 올라온다. op 9의 setter는
해당 주소에 4바이트만 쓴다.

```text
GrantDraft + 4 = releaseIndex (u16)
GrantDraft + 6 = releaseGenerationLow (u16)
```

방금 Meter에서 인증해 복원한 tuple을 넣는다. 이 단계에는 포인터 쓰기나 전체
record 조작이 없고, 실패하면 export가 소모되므로 blind guessing 경로는 실질적으로
막혀 있다.

## 6. finalizer와 signer·policy 경계

GrantDraft에는 preview generation의 high16이 남아 있다. 취약한 native finalizer는 op 9가
쓴 release generation의 low16만 비교하여 scope 4 header를 만든다. 네이티브는 HMAC key를
모르지만 Target Java signer에 정상 경로로 header를 넘기므로, 세션 key로 계산한
16바이트 tag가 붙은 유효한 grant가 반환된다.

Gateway op 11은 cached preview grant와 제출 grant의 public slot만 비교하는 취약점이 있다.
Target은 같은 grant bytes에 대해 HMAC, session, owner, slot, nonce, scope 4를 모두 재검증하지만,
우리 grant는 정상 signer가 만들었으므로 전부 통과하고 private release profile을 연다.

## 파일 구성

- `solve.py`: RGS6 테이블 생성, stale read/write, grant 서명·asset 회수 전체
- `make_samples_v45.py`: 공개 PST6 정상 project 생성 및 형식 참고 헬퍼

참조 솔버는 매 세션의 nonce, public slot, source/project digest, release tuple을 응답에서
다시 구하므로 로컬에서 임의로 생성된 플래그와 팀별 원격 인스턴스 모두에 그대로
사용할 수 있다.
