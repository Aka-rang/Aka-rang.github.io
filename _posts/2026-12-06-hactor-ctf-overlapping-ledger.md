---
section: ctf
description: "잔류 프레임에 섞인 잡음과 오류를 구분하고 여러 장부의 기록이 맞물리는 과정을 정리한다."
title: "겹친 장부: 잔류 프레임"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, crypto]
tags: [writeup, hactor-ctf, crypto]
ctf_event: "2026 HACTOR CTF"
challenge: "겹친 장부: 잔류 프레임"
challenge_category: "Crypto"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/overlapping-ledger.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

### 겹친 장부: 잔류 프레임

**분야:** Crypto<br>
**풀이 환경:** VM 및 원격 인스턴스 없음

야간 장부 수집기가 남긴 캡처와 Linux x86-64 검증기가 회수됐습니다.
잔류 프레임과 암호 관계를 복원해 NIGHT-AUDIT release token을 찾으세요.

**제공 파일:** `README.md`, `ledger-decoder`, `ledger.cap`, `sample.cap`,
`sample.normalized`<br>
**플래그 형식:** `HACTOR{...}`

이 문서는 대회 종료 후 공개하는 전체 풀이입니다. 공식 솔버는 출제자 seed·정답 파일을
읽지 않고, 최종 참가자 배포물의 `ledger.cap`만으로 실제 AES-GCM 인증을 통과해 플래그를
복원합니다.

## 0. 실행 방법

Python 3.11 환경을 권장합니다.

```bash
python -m pip install -r requirements.txt
python solve.py ./CRYPTO-01_v8
```

Windows Python Launcher를 사용한다면 현재 폴더 기준의 상대경로로 실행할 수 있습니다.

```powershell
py -3.11 -m pip install -r requirements.txt
py -3.11 solve.py .\CRYPTO-01_v8
```

정상 출력의 마지막 줄은 다음과 같습니다.

```text
HACTOR{roots_codes_and_noisy_rings}
```

## 1. 전체 구조

풀이 흐름은 다음과 같습니다.

```text
LGR6 프레임 정규화
  → sample KAT로 역변환 검증
  → bundle별 GCM nonce 충돌 다항식의 세 근 복원
  → GF(257) RS code-equivalence 후보 열거
  → 후보별 masked RLWE tape 복구
  → 48차원 CVP에서 short secret 검증
  → route digest와 wrap key 계산
  → AES-256-GCM 봉인 해제
```

공개 파일 중 `ledger-decoder`는 캡처 형식과 일부 검증 계약을 복원하는 기준이고,
`sample.cap`·`sample.normalized`는 역변환이 맞는지 확인하는 known-answer vector입니다.

## 2. LGR6 캡처 정규화

`ledger-decoder`를 역분석하면 캡처의 20바이트 헤더와 각 프레임의 16바이트 헤더를
찾을 수 있습니다. 프레임 payload에는 다음 변환이 겹쳐 있습니다.

1. frame header와 capture ID에서 xorshift32 stream을 만든다.
2. byte XOR와 8비트 회전을 되돌린다.
3. 블록 내부 affine permutation을 역으로 적용한다.
4. CRC32와 trailer SHA-256을 확인한다.

`capture.py`의 `read_capture()`가 이 절차를 구현합니다. 먼저 `sample.cap`을 읽어 만든
정규화 self-test blob이 `sample.normalized`와 정확히 같아야 합니다. 이 검사를 건너뛰면 이후
프레임 종류가 그럴듯해 보여도 byte order와 순열 방향이 잘못됐을 수 있습니다.

정규화된 실제 캡처에는 세 종류가 있습니다.

- `CONFIG`: RS/RLWE 매개변수, 공개 다항식 `U,V`, masked `b0,b1`, descriptor
- `BUNDLE`: AAD, nonce·ciphertext 두 쌍, root 순서의 capsule 세 개
- `SEAL`: 마지막 AES-GCM nonce, AAD, ciphertext, tag

## 3. 로컬 무결성과 sample contract

각 bundle의 첫 digest는 AAD와 정렬된 record ID·nonce·ciphertext의 canonical transcript
해시입니다. 두 번째 digest는 두 nonce의 XOR에 `LGR7-NONCE-DELTA` domain을 붙인 값입니다.
세 capsule symbol의 weighted checksum, CONFIG의 cross-bundle checksum도 모두 다시
계산합니다.

CONFIG의 두 번째 공개 다항식은 첫 다항식의 `17·31` recurrence로부터 만들어집니다.
module checksum은 순서까지 묶으므로 값만 맞추고 두 다항식을 바꾸면 통과하지 않습니다.

sample contract는 toy selected entry 여덟 개에서 record token `T_i`를 만들고 다음 aggregate를
계산합니다.

```text
R = SHA256(domain_R || T_0 || ... || T_7)
```

이어 toy `U,V`, residual, short secret으로 negacyclic 관계와 `W`, route digest, wrap key를
계산합니다. 이 전체 직렬화가 `sample.normalized`와 일치하는지 검사하면 실제 봉인 단계에서
필요한 endian과 domain을 미리 확정할 수 있습니다.

## 4. GCM nonce 충돌에서 세 근 복원

bundle 하나에는 같은 GCM key 아래 nonce가 관련된 두 레코드가 있습니다. 두 tag 관계를
정리하면 GHASH key 후보가 GF(2^128)의 3차 다항식 근으로 나타납니다. 공식 솔버는 다항식을
제곱 없는 부분으로 정규화하고 GCD/분해를 수행해 bundle마다 정확히 세 근을 얻습니다.

```text
roots_per_bundle = [3,3,3,3,3,3,3,3]
```

근은 정수 오름차순으로 정렬하고 capsule 세 개와 대응시킵니다. capsule 앞 2바이트는
GF(257) symbol이고 나머지는 다음 단계 transform share입니다. 한 bundle만 보면 셋 모두
가능해 보이므로 여덟 bundle의 전역 RS 관계가 필요합니다.

## 5. GF(257) RS code-equivalence

bundle을 ASCII ID 오름차순으로 정렬한 뒤 각 bundle에서 symbol 하나씩 고릅니다. 그러나
physical 위치가 evaluation 위치와 같다는 보장은 없습니다. 다음 affine interleaver를 함께
열거합니다.

```text
word[p] = symbol[(a*p+b) mod 8]
a ∈ {1,3}, b ∈ [0,7]
```

`word[0..7]`이 점 `1..8`에서 차수 6 미만 다항식의 평가값인지 검사하면 3^8 전체 조합을
무작정 봉인 키에 대입하지 않고 code-equivalence class만 남길 수 있습니다. 최종 배포본에서는
12개 class가 남습니다.

## 6. transform key와 masked RLWE tape

class 하나를 고르면 선택된 GHASH 근, GF(257) symbol, transform share를 얻습니다. 여기에
bundle AAD·nonce·ciphertext의 canonical digest를 묶어 transform key를 만듭니다. key에서
word permutation과 SHA-256 counter mask를 복원하면 CONFIG의 32개 masked word가
`b0 || b1`으로 되돌아옵니다.

중요한 점은 `b0,b1`만 직접 검사해서는 class를 고를 수 없다는 것입니다. 올바른 후보는
두 RLWE 표본이 같은 짧은 secret을 공유한다는 전역 조건으로 결정됩니다.

## 7. 48차원 lattice와 유일한 short secret

공개 `U,V`의 negacyclic multiplication matrix를 세로로 쌓아 32×16 행렬 `M`을 만듭니다.
다음 관계를 동시에 만족해야 합니다.

```text
b0 = U*s + e0  (mod q)
b1 = V*s + e1  (mod q)
```

공식 솔버는 `q·I_32`와 `(M의 열 || unit vector)`로 48차원 lattice를 만들고 target
`(b0 || b1 || 0^16)`에 LLL+Babai nearest-plane을 적용합니다. target과 가장 가까운
lattice vector의 차이는 다음 꼴입니다.

```text
(e0 || e1 || -s)
```

모든 계수가 `[-2,2]`에 들어오는 class는 정확히 하나입니다.

```text
code_equivalence_classes = 12
rlwe_valid_classes       = 1
valid_class_index        = 6
```

직접 masked tape를 secret으로 오인하는 지름길은 실패하며, 실제 출력에서도
`masked_tape_direct_solution=false`로 확인됩니다.

## 8. route digest와 봉인 해제

선택된 각 record에서 `T_i`를 만들고 aggregate `R`을 계산합니다. `U,V,b0,b1`의
little-endian 직렬화를 `R`과 묶어 module `W`를 만들고, transform key·`R`·`W`·short
secret·`T_0..T_7`을 route domain에 넣습니다.

최종 배포본의 route digest는 다음 값입니다.

```text
b4040f888d0b2f0210aaf7dadd4ff921de556659cb5836c8a5d6a79a0e8cbaca
```

```text
wrap_key = SHA256("HCTR-J0-RS-RLWE-WRAP-v8" || route_digest)
```

이 키로 SEAL의 `ciphertext || tag`를 AES-256-GCM 인증 복호화합니다. tag가 검증된 평문에서
최종 플래그를 얻습니다.

## 9. 공개 솔버 구성

- `solve.py`: 전체 파이프라인과 최종 GCM 복호화
- `capture.py`: LGR6 프레임 정규화와 타입 파싱
- `common.py`: GF 다항식, RS, negacyclic RLWE, lattice 보조 함수
- `requirements.txt`: `cryptography`, `sympy`

이 폴더에는 생성기, seed, truth, 평문 플래그가 없습니다. `solve.py`는 명령행으로 받은
참가자 자료 디렉터리만 읽습니다.

## 10. 흔한 오답 경로

- sample KAT을 생략한 채 실제 캡처의 순열 방향을 추측한다.
- 각 bundle에서 첫 번째 GHASH 근을 고정한다.
- capsule symbol만 RS에 넣고 interleaver `(a,b)`를 고려하지 않는다.
- local checksum을 통과한 descriptor를 곧바로 정답으로 선택한다.
- RLWE 두 표본을 독립적으로 풀어 서로 다른 secret을 허용한다.
- 작은 residual 조건 없이 가장 가까워 보이는 lattice 결과를 채택한다.
- GCM tag 대신 `HACTOR{` 접두사만 확인한다.

최종 플래그는 다음과 같습니다.

```text
HACTOR{roots_codes_and_noisy_rings}
```
