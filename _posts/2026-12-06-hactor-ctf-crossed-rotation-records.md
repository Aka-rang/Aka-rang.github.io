---
section: ctf
description: "키 회전 중계기의 캡처를 해석하고 오류 정정 결과와 계약 검증 기록을 교차 확인한다."
title: "교차된 회전 기록"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, crypto]
tags: [writeup, hactor-ctf, crypto]
ctf_event: "2026 HACTOR CTF"
challenge: "교차된 회전 기록"
challenge_category: "Crypto"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/crossed-rotation-records.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

### 교차된 회전 기록

**분야:** Crypto<br>
**풀이 환경:** 별도 VM 및 원격 인스턴스 없음

키 회전 중계기의 바이너리 캡처와 무결성 검사 도구가 회수됐습니다.
검사 도구와 검증용 sample을 분석해 handoff 캡처의 계약과 암호학적 기록을
복원하고, 마지막 operator token을 획득하세요.

**제공 파일:** `README.md`, `relay-decoder`, `sample.cap`, `sample-vector.txt`,
`contract-notes.txt`, `handoff.cap`<br>
**플래그 형식:** `HACTOR{...}`

> 이 문서는 대회 종료 후 공개하는 전체 풀이입니다. 문제를 푸는 동안에는 제공된
> 여섯 파일만으로 아래 결과를 모두 재현할 수 있습니다.

## 0. 문제 요약

제공 파일은 다음과 같습니다.

```text
README.md
relay-decoder
sample.cap
sample-vector.txt
contract-notes.txt
handoff.cap
```

목표는 `sample.cap`으로 캡처 정규화 규칙을 확인하고, `handoff.cap`에 섞인 오류 정정
코드·계약 VM·곡선 응답·sparse moment를 교차 검증해 Type40 봉인을 여는 것입니다.

전체 흐름은 다음과 같습니다.

```text
RLY5 캡처 정규화
  → Type30 계약 선택
  → GF(2^16) calibration RS 정정
  → x-only invalid-curve 부분군 로그
  → 비공약 2차원 CRT
  → 61비트 outer RS 정정
  → Cauchy 역변환과 sparse moment 복원
  → 숨은 affine basis와 response role 복원
  → bounded scalar assembly
  → ECDH · VM KDF · AES-GCM
```

## 1. RLY5 캡처 정규화

`relay-decoder`를 역분석하면 캡처 처리 순서를 복원할 수 있습니다.

- header nonce와 frame state
- kind mask와 state tag
- xorshift32
- rotate/XOR 마스킹
- 서로소 permutation 두 개
- TLV schema와 CRC

먼저 `sample.cap`을 파싱합니다. 정규화한 세 레코드와 전체 SHA-256이
`sample-vector.txt`와 일치해야 합니다. 이 검사가 맞아야 이후 타입과 필드 값도 신뢰할
수 있습니다.

같은 파서를 `handoff.cap`에 적용하면 총 158개 프레임이 나옵니다.

| 타입 | 개수 | 의미 |
|---|---:|---|
| Type10 | 1 | calibration 메타데이터 |
| Type11 | 48 | GF(2^16) calibration 심볼 |
| Type20 | 1 | 곡선·범위 메타데이터 |
| Type21 | 10 | invalid-curve probe |
| Type22 | 24 | x-only probe response |
| Type30 | 4 | 계약 VM 후보 |
| Type32 | 21 | 계약 KAT 벡터 |
| Type31 | 48 | outer route 심볼 |
| Type40 | 1 | 최종 봉인 |

정규화된 `handoff.cap`의 전체 digest는 다음 값입니다.

```text
faddbf301f2ae90747f01c03240e225794318218cb3c28f4ab27e7535f51661b
```

## 2. Type30 계약 VM 선택

Type30 후보 하나는 17개 opcode와 여러 상수로 구성됩니다. opcode는 Type22 응답
정규화, probe topology, Type31 route 복원, sparse transition, bounded assembly와 최종
KDF를 함께 정의합니다.

Type32의 21개 KAT를 각 후보에 실행합니다. family 1~5의 통과 여부를 캡처에 기록된
Type30 순서대로 쓰면 다음과 같습니다.

| 순서 | descriptor | family 1~5 |
|---:|---|---|
| 1 | `00c62998525c66af` | `01111` |
| 2 | `66040a6c2ab52a1c` | `11111` |
| 3 | `5d963482c420bab9` | `11100` |
| 4 | `27682714bdd0894c` | `10111` |

따라서 실제 계약은 두 번째 후보입니다.

```text
66040a6c2ab52a1c
```

후보가 네 개이고 KAT가 21개이므로 실제 검사 실행은 84회입니다. pass pattern의 집합만
맞추고 캡처 순서를 섞으면 이후 topology와 KDF가 어긋납니다.

## 3. Type11 calibration RS 정정

Type10과 Type11에서 다음 코드를 확인할 수 있습니다.

```text
field              = GF(2^16)
primitive polynomial = 0x1100b
n                  = 48
k                  = 40
maximum errors     = 4
```

Berlekamp–Welch에서는 차수 제한을 만족하는 `Q(x)`와 monic `E(x)`를 찾아
`Q(x_i)=y_iE(x_i)`를 만족시킨 뒤 `P=Q/E`를 계산합니다. 복구한 `P`로 48개 평가값을
다시 만들면 오류 위치를 결정할 수 있습니다.

현재 캡처의 1-based 오류 위치는 다음과 같습니다.

```text
3, 22, 32, 39
```

정정된 평가값 중 앞 40개는 연속한 네 개씩 row-major 2×2 행렬로 묶습니다.

```text
40 symbols → 10 calibration matrices

[s0 s1]  [s4 s5]      [s36 s37]
[s2 s3], [s6 s7], ... [s38 s39]
```

정정된 평가값 48개를 각각 2바이트 big-endian으로 이어 SHA-256한 값이
`calibration_digest`입니다. 데이터 심볼 40개만 해시하면 마지막 KDF가 맞지 않습니다.

## 4. Type21·22 invalid-curve 응답

Type20에는 기준 소수, 비밀 범위, smooth factor 상한과 정상곡선 정보가 들어 있습니다.
`2^35`는 비밀 스칼라 범위가 아니라 **smooth factor의 배타적 상한**입니다.

Type21의 probe 열 개는 정상 `b=7` 곡선이 아니라 각각 다른 다음 곡선 위의 점입니다.

```text
y^2 = x^3 + b  (mod p)
```

각 probe는 smooth subgroup에 놓여 있고 Type22에는 총 24개의 x-only 응답이 있습니다.
선택된 계약으로 Type22의 aux mask, rotate, bit-plane과 sign을 먼저 되돌립니다. 이
변환은 **응답 레코드 하나의 네 u64 lane 내부에서만** 적용됩니다. 여러 레코드의 비트를
이어 붙여 회전하면 안 됩니다.

probe 하나의 처리는 다음과 같습니다.

1. 곡선 차수를 부분 인수분해하고 `2^35`보다 작은 소인수 거듭제곱만 남깁니다.
2. probe를 실제로 소거하는 최소 smooth order까지 줄입니다.
3. 응답 x좌표를 `(x,+y)`와 `(x,-y)` 두 점으로 lift합니다.
4. 각 prime-power 성분에서 BSGS/Pohlig–Hellman을 수행합니다.
5. 성분별 residue를 CRT로 합치고 점 곱으로 다시 검증합니다.
6. 해당 probe의 response 중 서로 다른 두 개를 `u/v`에 배정하는 순열과 x-only
   부호를 모두 열거합니다.

calibration 행렬이

```text
[a b]
[c d]
```

이고 두 관측 residue가 `u`, `v`라면 후보 비밀 residue는 다음과 같습니다.

```text
det = a*d - b*c
x = (d*u - b*v) / det
y = (-c*u + a*v) / det
```

모든 연산은 해당 probe subgroup order에서 수행합니다. 행렬의 determinant가 역원을
갖는지도 반드시 확인합니다.

## 5. 비공약 2차원 CRT

선택된 VM topology에서 probe는 다음처럼 다섯 개씩 두 lane으로 나뉩니다.

```text
lane 0 = {0, 2, 4, 7, 8}
lane 1 = {1, 3, 5, 6, 9}
```

각 probe에서 두 비밀의 residue 후보가 함께 나오므로 두 좌표를 동시에 결합해야 합니다.
모듈들은 완전히 서로소가 아닙니다. 두 합동식

```text
z ≡ r1 (mod m1)
z ≡ r2 (mod m2)
```

은 다음 shared-GCD 조건을 만족할 때만 결합할 수 있습니다.

```text
r1 ≡ r2 (mod gcd(m1,m2))
```

각 lane 내부 후보를 generalized CRT로 확장한 뒤 두 lane을 shared-GCD bucket으로 묶고,
Type20의 비밀 범위 안에 드는 조합만 interval join으로 찾습니다.

현재 캡처의 중간 검증값은 다음과 같습니다.

```text
left modulus bits    = 104
right modulus bits   = 132
shared divisor bits  = 47
bounded pairs        = 263
```

263개는 오답이 아니라 다음 sparse support 단계가 구분하도록 남겨 둔 후보입니다.

## 6. Type31 outer RS 정정

선택된 계약으로 Type31의 aux mask와 route 변환을 되돌리면 61비트 소수체의 원소 48개가
나옵니다. 이 값에는 다음 RS 코드가 적용되어 있습니다.

```text
RS(48,32)
errors = 8
```

소수체 Berlekamp–Welch로 정정한 1-based 오류 위치는 다음과 같습니다.

```text
11, 13, 16, 25, 33, 35, 38, 48
```

여기서 얻은 32개 값은 두 lane이나 16개 쌍이 아니라 **Cauchy로 섞인 coefficient
vector 하나**입니다.

## 7. Cauchy 역변환과 16-sparse moment

선택된 계약에서 Cauchy 행렬의 base는 `1`과 `64`입니다.

```text
C[r,c] = 1 / ((1+r) + (64+c))  (mod q)
```

outer RS에서 얻은 32개 coefficient에 대해 다음 선형계를 풉니다.

```text
C · moments = coefficients
```

그러면 하나의 32항 moment sequence `m[0]...m[31]`이 나옵니다. 이 sequence는 support
16개로 생성됐습니다.

```text
m[k] = Σ weight[i] * root[i]^k,  i=0..15
```

16×16 Hankel 선형계로 다음 recurrence의 계수 `c[0]...c[15]`를 구합니다.

```text
m[n+16] + Σ c[j]m[n+j] = 0,  j=0..15
```

`x^16 + Σc[j]x^j`를 Cantor–Zassenhaus로 분해하면 transformed locator 16개가
나옵니다. 이어 Vandermonde 선형계를 풀어 weight 16개를 복구합니다.

```text
V[k,i] = root[i]^k
V · weights = moments[0:16]
```

모든 32개 moment를 다시 만들어 확인합니다. 31개 prefix만 사용하면 다른 support도 같은
prefix를 만들 수 있으므로 32번째 moment가 필수입니다.

## 8. 숨은 affine locator basis

CRT 후보쌍 `(first,second)`의 locator는 raw residue가 아닙니다. 선택된 VM의
`locator_domain`, slice, endian 규칙으로 다음처럼 계산합니다.

```text
h = decode_slice(
      SHA256(locator_domain || first[23B-BE] || second[23B-BE])
    ) mod q
```

moment에서 나온 root `z`와 후보 locator `h` 사이에는 숨은 affine 관계가 있습니다.

```text
z = A*h + B  (mod q)
```

서로 다른 두 쌍으로

```text
A = (z1-z0) / (h1-h0) mod q
B = z0 - A*h0 mod q
```

를 계산합니다. 16개 root 전부가 서로 다른 후보 locator로 역변환되는 `(A,B)`는 하나뿐입니다.
이 결과로 support 후보 16개가 결정됩니다.

support key는 선택된 VM의 domain과 다음 값을 해시해 만듭니다.

```text
support_domain
|| A || B
|| sorted(locator[0] || weight[0] || ... || locator[15] || weight[15])
```

정수는 모두 u64 big-endian입니다.

## 9. Response role과 유일한 비밀쌍

support key는 probe마다 Type22 응답의 정렬 순서를 결정합니다.

```text
SHA256(order_domain || support_key || probe_index[2B] || role[1B])
```

이 해시로 response position을 정렬하고 role 0과 role 1을 calibration 행렬에 다시
대입합니다. 모든 probe residue와 x-only 부호를 만족하는 비밀쌍은 정확히 하나입니다.

signed transcript digest에는 각 선택 응답의 canonical x뿐 아니라 선택된 sign bit도
포함해야 합니다. x좌표만 해시하면 다음 transition이 맞지 않습니다.

## 10. Route evidence와 sparse transition

정정된 route 48개와 1-based 오류 위치 8개로 route evidence를 만듭니다. 오류 위치는
6바이트 bitmap이며 `(position-1)`의 비트를 켭니다.

```text
route_root = SHA256(
    sparse_domain || "routes"
    || corrected_route[0:48] as u64-BE
    || error_bitmap[6]
)
```

실제 계약이 선택한 edge는 다음과 같습니다. 인덱스는 0-based입니다.

```text
edge indices = (5, 14, 27, 41)
edge order   = (2, 0, 3, 1)
sign mask    = 0b1010
sparse roles = (3, 7)
```

각 edge fingerprint를 VM 순서로 재배열하고 sign mask를 적용합니다. 정렬된
`(locator,weight)` 중 role 3과 7, route root, 네 edge와 signed transcript를
`sparse_domain` 아래에서 해시하면 sparse state가 됩니다.

## 11. Bounded assembly와 point transition

lane 1 probe order들의 LCM이 assembly modulus입니다.

```text
assembly modulus bits = 132
```

각 비밀은 다음과 같이 조립합니다.

```text
low  = secret mod assembly_modulus
lift = secret // assembly_modulus
secret = low + assembly_modulus * lift
```

bounded assembly KAT의 필드는 scalar마다 `17-byte modulus`, `17-byte low residue`,
`7-byte lift`입니다. 현재 캡처의 lift는 두 개 모두 49비트이며 최종 스칼라는 각각
23바이트입니다.

point-bound transition에서는 스칼라를 toy curve에 바로 곱하지 않습니다.

```text
r = BE64(SHA256(point_domain || scalar[23B])[:8]) mod (2^61-1)
P = (r or 1) * toy_base
```

두 toy point의 `x||y`와 sparse state를 다음처럼 묶습니다.

```text
transition_digest = SHA256(
    point_domain || "points" || sparse_state || point_bytes
)
```

## 12. Type40 ECDH·KDF·AES-GCM

Type40은 다음 필드를 갖습니다.

```text
peer point 1       = x 32B || y 32B
peer point 2       = x 32B || y 32B
nonce              = 12B
AAD                = 14B = "relay5|handoff"
ciphertext         = 76B
authentication tag = 16B
```

복원한 두 비밀 스칼라를 정상 `b=7` 곡선의 peer 두 개에 곱하고 ECDH x좌표를 얻습니다.
최종 KDF 입력은 다음 다섯 개입니다.

```text
0: ECDH x-coordinate 1
1: ECDH x-coordinate 2
2: calibration digest
3: support key
4: transition digest
```

실제 계약에서 복원한 KDF 값은 다음과 같습니다.

```text
kdf_domain = 4cf27a9106d835beea14702b5d93c168
kdf_order  = (0, 1, 2, 3, 4)
```

따라서 키 계산은 단순한 다섯 입력 연결 해시가 아니라 domain을 포함합니다.

```text
key = SHA256(kdf_domain || inputs[0] || inputs[1]
                         || inputs[2] || inputs[3] || inputs[4])
```

이 키로 `ciphertext || tag`를 AES-256-GCM 인증 복호화합니다. 접두사가 그럴듯한지만
보는 것이 아니라 16바이트 tag가 반드시 검증돼야 합니다.

복호화된 평문은 다음과 같습니다.

```text
handoff=approved
operator_token=HACTOR{mixed_twist_residues_need_joint_crt}
```

최종 플래그:

```text
HACTOR{mixed_twist_residues_need_joint_crt}
```

## 13. 최종 재현 체크포인트

구현이 맞으면 다음 값이 나옵니다.

```text
frames                         = 158
selected descriptor            = 66040a6c2ab52a1c
calibration errors (1-based)   = [3,22,32,39]
outer errors (1-based)         = [11,13,16,25,33,35,38,48]
bounded candidate pairs        = 263
moments                        = 32
support roots / weights        = 16 / 16
affine basis recovered         = yes
role-consistent pairs          = 1
assembly modulus bits          = 132
lift bits                      = 49 / 49
Type22 responses consumed      = 24
derived public points          = 2
handoff digest                 = b999d5a01668464298a2e833d2ceffc185967ab0dea3f7600a7d1159e2c7bac2
```

## 14. 흔한 오답 경로

- Type30 pass pattern의 집합 순서를 캡처 후보 순서로 오해한다.
- Type22 aux 변환을 여러 레코드에 걸쳐 적용한다.
- x-only response의 `+y/-y` 부호를 하나로 고정한다.
- 모든 probe modulus가 서로소라고 가정한다.
- `2^35`를 비밀 스칼라 범위로 해석한다.
- outer RS가 반환한 32개 값을 두 lane으로 나눈다.
- 32×32 Cauchy 역변환을 생략한다.
- moment root를 CRT candidate locator와 직접 동일시한다.
- 31개 moment만 사용하고 마지막 moment를 버린다.
- 오류 bitmap을 0-based 위치 자체로 직렬화한다.
- lane 0 modulus로 bounded assembly를 수행한다.
- Type22 sign을 transcript digest에서 제외한다.
- 스칼라를 hash-to-scalar 없이 toy curve에 바로 곱한다.
- `kdf_domain`이나 `kdf_order`를 생략한다.
- 평문 접두사만 확인하고 GCM tag를 검증하지 않는다.

## 15. 검증 결론

이 풀이는 테스트용 복호화 키나 출제자 secret을 사용하지 않습니다. 참가자에게 제공된
`relay-decoder`, `sample.cap`, `sample-vector.txt`, `contract-notes.txt`, `handoff.cap`만으로
두 비밀 스칼라와 최종 AES-GCM 키를 계산합니다.

최종 배포본에서 전체 풀이를 다시 실행했을 때 Type30 후보 네 개와 Type32 KAT 84회를
모두 처리하고, calibration/outer 오류 정정, support 16개, 유일한 role pair, 49/49비트
lift와 AES-GCM 인증 태그 검증을 거쳐 위 플래그가 재현됐습니다.

## 16. 공식 솔버 실행

Python 3.11 환경을 권장합니다.

```bash
python -m pip install -r requirements.txt
python solve.py ./CRYPTO-03_v9
```

공개 솔버 파일은 다음과 같습니다.

- `solve.py`: 오류 정정, 부분군 로그, CRT, sparse support, ECDH와 GCM 전체 흐름
- `protocol.py`: RLY5 캡처 정규화
- `capture_schema.py`: Type10~40 구조 파싱
- `mini_vm.py`: Type30 opcode와 KAT 실행
- `common.py`: GF/곡선/RS/CRT 보조 연산

이 폴더에는 생성기, seed, truth, 평문 플래그가 없습니다. 정상 실행의 마지막 줄은
다음과 같습니다.

```text
HACTOR{mixed_twist_residues_need_joint_crt}
```
