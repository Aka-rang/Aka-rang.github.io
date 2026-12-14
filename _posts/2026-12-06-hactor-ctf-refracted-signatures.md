---
section: ctf
description: "키 회전 장치의 캡처와 계약 검증 규칙을 분석하고 서명식과 암호화된 기록의 관계를 확인한다."
title: "굴절된 서명식: 캡처 계약"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, crypto]
tags: [writeup, hactor-ctf, crypto]
ctf_event: "2026 HACTOR CTF"
challenge: "굴절된 서명식: 캡처 계약"
challenge_category: "Crypto"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/refracted-signatures.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

### 굴절된 서명식: 캡처 계약

**분야:** Crypto<br>
**풀이 환경:** 별도 VM 및 원격 인스턴스 없음

키 회전 장치에서 회수한 binary capture와 contract VM을 분석해 봉인된 release
secret을 복원하세요.

**제공 파일:** `README.md`, `contract-vm`, `capture.bin`, `kat.bin`, `sample.cap`<br>
**플래그 형식:** `HACTOR{...}`

이 문서는 대회 종료 후 공개하는 전체 풀이입니다. 공식 솔버는 최종 참가자 배포물의
`capture.bin`만 입력으로 사용하며 생성기, seed, truth, 평문 flag 파일을 읽지 않습니다.

## 0. 실행 방법

Python 3.11과 `python-flint`가 필요합니다.

```bash
python -m pip install -r requirements.txt
python solve.py ./CRYPTO-04_v10/capture.bin
```

정상 출력 마지막 줄은 다음과 같습니다.

```text
HACTOR{mobius_calibration_unmasks_nonce_roots}
```

## 1. 전체 흐름

```text
HCR5CAP 프레임 파싱
  → RS calibration 오류 3개 정정
  → scaled Cauchy code-equivalence mapping 복원
  → descriptor별 79차원 modular-LWE
  → residual에서 60 route bit 복원
  → Schnorr cubic recurrence GCD
  → 두 base scalar와 120 nonce 복원
  → joint witness 검증
  → 계약 KDF · AES-256-GCM
```

`contract-vm schema`, `domains`, `kat`, `audit` 출력과 `kat.bin`은 byte order와 축 방향을
고정하는 공개 증거입니다. 공식 코드의 `contract_math.py`는 여기서 복원 가능한 상수와
해시 식만 담고 있으며 제작용 난수나 비밀은 포함하지 않습니다.

## 2. HCR5CAP 파싱

`contract-vm`의 file parser를 역분석하면 20바이트 `HCR5CAP` header와 16바이트 aligned
frame header를 얻습니다. header CRC와 각 frame의 CRC32를 검증한 뒤 다음 프레임을 읽습니다.

| 프레임 | 역할 |
|---|---|
| META | field modulus, profile/step/sample 차원, LWE bound |
| CALIBRATION | 손상된 RS 평가값과 12개 Möbius transform |
| SUPPORT·MATRIX | canonical Cauchy support와 public matrix |
| LWE_A·LWE_B | profile별 72개 modular sample |
| SCHNORR | profile·step별 두 후보 응답 |
| DESCRIPTORS | mapping/slot/route/coefficient/KDF 모드 후보 |
| WITNESS | 모든 증거 family를 묶는 joint digest |
| SEALED | nonce, AAD, ciphertext, GCM tag |

`capture_format.py`의 `frame_map()`이 이 과정을 구현합니다. 길이와 multiplicity도 함께
검사하므로 프레임을 단순히 magic 검색으로 뽑는 것보다 안전합니다.

## 3. KAT과 직렬화 계약

`kat.bin`에는 code-equivalence, LWE, Schnorr, recurrence에 대한 known-answer vector가
두 세트씩 들어 있습니다. `contract-vm`이 사용하는 동일한 경로로 KAT을 재생하면 다음을
확정할 수 있습니다.

- field element는 32바이트 big-endian
- canonical support는 x 12개 뒤 y 12개
- public matrix에는 독립적인 행·열 순열과 양측 scaling이 존재
- mapping 방향은 public→canonical
- `A[canonical profile][slot][secret index]`
- `b[public profile][slot]`
- Schnorr 후보는 `s` 정렬 뒤 route bit로 선택
- recurrence 입력은 secret 6개, profile 2바이트 BE, key 1바이트

후자의 도메인은 `HCTR-GLOBAL-RECURRENCE-v8r4`이며 SHAKE-256 128바이트를 네 field
coefficient로 나눕니다.

## 4. RS calibration과 Möbius transform

CALIBRATION은 54개 평가값 중 message 48개, 오류 최대 3개인 RS code입니다.
Berlekamp–Welch로 48개 message를 복원하고 다시 54개로 extend해 손상 위치를 찾습니다.

최종 배포본의 0-based 손상 위치는 다음과 같습니다.

```text
[0, 32, 50]
```

복원한 48개 값은 연속한 네 개씩 다음 Möbius transform을 만듭니다.

```text
M(x) = (a*x + b) / (c*x + d)  (mod q)
```

profile마다 하나씩 총 12개입니다. determinant가 0이거나 실제 base에서 denominator가
0이 되는 후보는 허용하지 않습니다.

## 5. scaled Cauchy code-equivalence

canonical matrix는 공개 support에서 다음과 같이 계산됩니다.

```text
C[i,j] = 1 / (x_i + y_j)  (mod q)
```

public matrix는 canonical matrix에 행·열 순열과 양측 nonzero scale이 적용된 것입니다.
scale과 column permutation에 불변인 2×2 cross-ratio를 사용합니다.

두 행 `u,v`와 두 열 `i,j`에 대해 다음 비율과 역수 중 작은 값을 edge invariant로 둡니다.

```text
r = C[u,i] * C[v,j] / (C[u,j] * C[v,i])
edge = min(r, 1/r)
```

행 쌍의 모든 column-pair edge를 정렬해 hash하고, 한 vertex에 incident한 11개 edge hash를
다시 정렬해 hash합니다. fingerprint가 12개 모두 유일하므로 public→canonical mapping이
결정됩니다.

최종 배포본의 direct mapping은 다음과 같습니다.

```text
[3,10,6,2,0,5,9,11,7,4,1,8]
```

## 6. descriptor와 79차원 modular-LWE

descriptor는 mapping 방향, slot 순서, route 변환, coefficient 순환, KDF 순서를 다르게
제안합니다. local KAT 하나만 보고 고르지 않고 네 후보 각각을 끝까지 검증합니다.

한 descriptor의 mapping/slot 규칙으로 12 profile × 6 sample을 canonical 축에 놓습니다.

```text
b_i = <A_i, secret> + error_i  (mod q)
dimension(secret) = 6
|error_i| < 2^232
```

공식 솔버는 72개의 `q^2` diagonal, 여섯 secret row, `2^232` scaling coordinate와 target
embedding을 포함한 79차원 lattice를 구성합니다. `python-flint`의 LLL과 nearest-plane으로
후보를 얻은 뒤 72개 식을 전부 다시 대입합니다.

단순히 LLL에서 가장 짧아 보이는 vector를 고르는 것이 아니라 모든 centered residual이
bound 안인지 확인해야 합니다. 최종 배포본에서 descriptor 1과 3은 이 단계에서 탈락합니다.

## 7. residual에서 route bit 복원

profile마다 residual 여섯 개 중 앞 다섯 개는 Schnorr step과 연결됩니다. contract가 정한
quarter와 parity 규칙으로 각 residual을 0/1 route bit로 바꿉니다. 총 12×5=60비트입니다.

descriptor가 route mode를 뒤집거나 rotate하도록 지시하면 그 변환까지 적용합니다. 잘못된
route도 일부 Schnorr row는 맞출 수 있으므로 다음 recurrence를 전 profile에서 검증해야 합니다.

## 8. Schnorr 경로와 cubic recurrence

각 `(profile, step)`에는 `s`가 다른 두 Schnorr 후보가 있습니다. route bit로 key 0 경로를
고르고 반대 후보를 key 1 경로로 둡니다.

서명식은 다음과 같습니다.

```text
s_t = nonce_t + e_t * transformed_secret  (mod q)
```

secret 6개에서 profile/key별 cubic coefficient `(a,b,c,d)`를 만들고 nonce가 다음 recurrence를
만족해야 합니다.

```text
nonce_(t+1) = a*nonce_t^3 + b*nonce_t^2 + c*nonce_t + d  (mod q)
```

각 transition에서 `nonce_t`에 대한 다항식을 만들고 네 다항식의 GCD를 계산합니다. 선형
GCD의 근이 해당 profile/key의 transformed secret입니다. Möbius inverse를 적용하면 원래
base scalar가 나오며, 12 profile에서 같은 key의 base가 모두 같아야 합니다.

이 검증으로 두 base scalar와 120개 nonce가 복원됩니다. descriptor 0은 이 route/recurrence
단계에서 탈락합니다.

## 9. joint witness

남은 descriptor에 대해 다음 값을 계약 순서로 직렬화합니다.

```text
"HCTR-GLOBAL-WITNESS-v8r5"
|| descriptor_id
|| public_to_canonical mapping
|| secret_vector[6]
|| errors[72]
|| route_bits[60]
|| base_scalars[2]
|| nonce_digest
```

field element는 모두 32바이트 big-endian입니다. SHA-256 결과가 WITNESS frame과 같아야
합니다. 이 검사는 서로 다른 evidence family에서 나온 값들을 하나로 묶으므로 각 단계의
독립적인 모호성을 마지막 GCM에 떠넘기지 않습니다.

최종 descriptor 결과는 다음과 같습니다.

```text
d0 = route fail
d1 = LWE fail
d2 = complete
d3 = LWE fail
```

## 10. KDF와 AES-GCM

descriptor 2가 지정한 KDF vector 순서로 다음 key를 계산합니다.

```text
SHA256(
  "HCTR-GLOBAL-SEAL-v8r4"
  || sorted(base_scalar_0, base_scalar_1)
  || secret_vector
  || calibration_digest
  || equivalence_digest
  || nonce_digest
)
```

각 digest의 내부 직렬화는 `contract_math.py`에 구현돼 있습니다. 이 key로 SEALED frame의
`ciphertext || tag`를 AES-256-GCM 인증 복호화합니다.

## 11. 공개 솔버 구성

- `solve.py`: binary capture 파싱, descriptor 전수 검증, witness와 GCM
- `solver_core.py`: RS/Cauchy/LWE/recurrence 복원 핵심
- `capture_format.py`: HCR5CAP frame parser
- `common.py`: field polynomial, RS, Möbius 연산
- `contract_math.py`: 공개 contract에서 복원한 상수·domain·직렬화 함수
- `requirements.txt`: `cryptography`, `python-flint`

`contract_math.py`는 제작용 `generate.py`를 대체하기 위해 만든 공개 전용 모듈입니다.
난수 생성이나 정답 데이터는 전혀 없고, `contract-vm domains/schema`와 KAT로 확인 가능한
식만 포함합니다.

## 12. 흔한 오답 경로

- RS 오류 위치를 1-based로 처리해 transform 경계를 한 칸 미룬다.
- public matrix의 row permutation만 복원하고 independent column scaling을 무시한다.
- Cauchy raw 값 자체를 fingerprint로 사용한다.
- `b`의 public profile 축을 canonical 축으로 먼저 바꾸지 않는다.
- residual bound를 signed centered value가 아닌 unsigned 정수에 적용한다.
- residual 여섯 개를 전부 route bit로 사용한다.
- Schnorr 후보의 원래 캡처 순서와 `s` 정렬 순서를 혼동한다.
- recurrence coefficient 입력에서 profile을 1바이트나 little-endian으로 쓴다.
- profile마다 다른 base scalar를 허용한다.
- descriptor를 GCM tag가 맞을 때까지 찍어 본다.
- joint witness에서 nonce 전체 대신 nonce digest를 써야 하는 계약을 놓친다.
- GCM tag를 검증하지 않고 평문 접두사만 확인한다.

최종 플래그는 다음과 같습니다.

```text
HACTOR{mobius_calibration_unmasks_nonce_roots}
```
