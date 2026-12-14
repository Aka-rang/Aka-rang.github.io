---
section: ctf
description: "플러그인 레지스트리의 공개 응답과 검증 상태를 대조하며 게시 영수증이 생성되는 흐름을 살펴본다."
title: "Plugin Registry"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, pwn]
tags: [writeup, hactor-ctf, pwn]
ctf_event: "2026 HACTOR CTF"
challenge: "Plugin Registry"
challenge_category: "Pwn"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/plugin-registry.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Plugin Registry
- **분야:** Pwn
- **환경:** 배정된 TCP 서비스, Linux x86-64 또는 WSL2 로컬 실행 환경
- **제공 파일:** `Plugin-Registry_v12-candidate.zip` (`registry-front`,
  `registry-engine`, `registry-policy`, 고정 loader/libc, `server.py`, `local.py`,
  `client.py`, `capsule.py`, `sample.py`, 환경·체크섬 파일)
- **플래그 형식:** `HACTOR{...}`

> 플러그인 레지스트리에 새 봉인 규칙이 적용된 뒤, 안정 채널의 게시 영수증이
> 반환되지 않고 있습니다.
>
> 배정된 TCP 서비스에서 플래그가 포함된 게시 영수증을 획득하세요.
>
> 첨부 ZIP에는 동일 구성의 로컬 실행 환경과 기본 클라이언트가 포함되어 있습니다.

## 요약

이 문제의 정답 경로는 256비트 candidate를 추측하는 것이 아니다. 첫 두 요청에서
Lens의 경계 밖 읽기를 만들고, 서로 다른 투영값을 합쳐 서버가 숨겨 둔 exact
candidate를 결정론적으로 복원한다. 그런 다음 세 번째 요청으로 candidate를 승격시키고,
네 번째 요청에서 Lease 수명 오류와 Policy의 slot-indexed 검증 비트 재사용을 이어
`sealed` 영수증을 받는다.

`solve.py`는 인사말의 난수·commitment·sealed commitment를 매 연결마다 읽어 모든
witness를 계산한다. 고정 플래그, 출제자 seed, 사전에 알고 있는 candidate는 없다.

## 실행

Python 3.10 이외의 추가 패키지는 필요하지 않다. 참가자 ZIP을 이 디렉터리 옆의
`player/`에 풀었다고 가정하면:

```bash
(cd player && python3 local.py up)
python3 solve.py --host 127.0.0.1 --port 7092 --verbose
(cd player && python3 local.py down)
```

대회 인스턴스가 TCP 토큰을 요구하는 구성이면 다음 둘 중 하나를 쓴다.

```bash
HACTOR_TCP_TOKEN=<32-hex> python3 solve.py --host HOST --port PORT
python3 solve.py --host HOST --port PORT --token <32-hex>
```

성공 시 표준 출력에 서버가 반환한 `receipt` 값, 즉 현재 인스턴스의 플래그가
출력된다.

## 1. 연결 종속 attempt

서버 인사말은 다음 형태다.

```text
PGR12/1 <nonce32> <candidate-commitment> <sealed-commitment> <budget>
```

캡슐의 record code와 digest는 `candidate`만으로 결정되지 않고, 아래의 attempt digest에
구속된다.

```text
SHA256("PGR12-ATTEMPT" || LE32(nonce) || commitment || candidate)
```

따라서 다른 연결의 캡슐을 재사용할 수 없다. 하지만 bootstrap candidate는 32바이트 0이므로
첫 요청은 공개 정보만으로 정상 인코딩할 수 있다. `capsule.py`가 wire code, record digest,
header digest를 모두 만든다.

## 2. Lens 영역 확장과 두 투영

첫 캡슐은 Tile, Lens, 내부 Route가 인접하도록 배치한다. `REBASE` proof는 정상적으로
계산하지만, 개별 object 경계가 아닌 전체 table 경계만 검사하는 빠진 조건 때문에
Lens의 window를 28 word에서 48 word로 늘릴 수 있다.

이제 offset 28에서 10 word를 `render`하면 Route 데이터가 노출된다. 단, 원본 16비트
word 자체가 아니라 mode에 따라 다른 projection이 나온다.

- mode 0: 원본의 bit 0∼11
- mode 1: 원본의 bit 5∼15와 bit 0

첫 응답으로 transcript를 계산해 mode 1 authenticator를 만든다. 두 투영의 겹치는 비트를
교차 검증하면 각 16비트 word가 유일하게 복원된다. 이 단계가 실제로는 추측이
아닌 이유다.

## 3. exact candidate 복원

복원한 Route word 8개는 Feistel 출력 순서 그대로 배치되지 않는다. attempt digest로
다음 순열을 되돌린다.

```text
offset = attempt_word & 7
stride = [1, 3, 5, 7][attempt_tag & 3]
position(i) = (offset + i * stride) & 7
```

그런 다음 네 개의 32비트 word에 8라운드 Feistel 역함수를 적용하면 32바이트
candidate를 재생성하는 seed가 나온다. 마지막으로 `SHA256(candidate)`를 인사말의
commitment와 비교하므로 오답을 즉시 제거할 수 있다.

## 4. candidate 승격

세 번째 캡슐은 여전히 bootstrap attempt로 인코딩하되, exact candidate와 다음 16바이트
proof를 `PROMOTE` record에 넣는다.

```text
SHA256("PGR12-E5" || bootstrap_attempt_digest
       || exact_candidate || LE32(second_transcript))[:16]
```

Engine은 이 요청 후 active attempt를 exact candidate로 바꾸지만 Front 응답은 bootstrap header에
대한 `miss`인 것이 정상이다.

## 5. Lease UAF로 PolicyFrame 전달

네 번째 캡슐은 exact candidate로 인코딩한다.

1. 초기 Tile/Lens를 해제한다.
2. Tile(105), Lease(101), Lease를 참조하는 Ticket(102)을 만든다.
3. Tile의 마지막 column에 `lane=2, count=3, delta=-2`를 적용한다.
4. 인접 Lease의 refcount가 2에서 0으로 변하고, sweep가 Lease를 해제한다.
5. Ticket의 참조는 갱신되지 않는다. 빈 cell에 Envelope(103)를 재할당한다.

결과적으로 Ticket을 submit하면 이제 Envelope의 64바이트 PolicyFrame이 별도 Policy
프로세스로 넘어간다.

## 6. Policy의 verified-bit 신원 혼동

Envelope의 scope 구성은 연결별 값으로 만든다.

```text
realm = LE64(SHA256("PGR12-F6" || nonce
                    || review_commitment || sealed_commitment)[:8])
drop = (realm ^ (realm >> 17)) & 15
delta = 1 << drop
selected = 3
```

Policy는 처음에 slot 3의 REVIEW token을 정상 검증한다. 그 후 drop-bit 정규화가 scope 0과
1을 합치고, 정렬·중복 제거 후 빈 slot 3에 내부 SEALED entry를 넣는다. 취약한
구현은 verified 상태를 entry 신원이 아닌 기존 slot 번호에 묶어 두었다. 따라서 새
SEALED entry가 REVIEW의 검증 비트를 상속하고, Front가 영수증을 반환한다.

## 파일 구성

- `solve.py`: 네 요청 전체, projection 합성, Feistel 역산, UAF·Policy 페이로드
- `capsule.py`: 연결 종속 PG12 캡슐 인코더
- `client.py`: 길이 프레이밍 TCP 클라이언트; 로컬과 토큰 게이트 원격 연결 지원

`--verbose`를 주면 각 단계의 서버 응답과 복원 candidate를 stderr에 출력하므로,
프로토콜을 재현하거나 자신의 익스플로잇과 비교하기 좋다.
