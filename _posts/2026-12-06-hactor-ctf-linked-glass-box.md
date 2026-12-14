---
section: ctf
description: "화이트박스 AES 구현에서 테이블과 외부 인코딩의 관계를 분석하고 계산 결과를 검증한다."
title: "연결된 유리 상자"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, crypto]
tags: [writeup, hactor-ctf, crypto]
ctf_event: "2026 HACTOR CTF"
challenge: "연결된 유리 상자"
challenge_category: "Crypto"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/linked-glass-box.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

### 연결된 유리 상자

**분야:** Crypto<br>
**풀이 환경:** 로컬 파일만 사용, 별도 VM 없음

폐기된 AES-128 white-box 장치에서 stripped evaluator와 table image를 회수했습니다.
장치의 보정 기준, 합성 16바이트 trajectory, 봉인 계약과 라운드 연결망을 분석해
내장된 AES master key를 복원하고 봉인 자료를 여세요.

**제공 파일:** `README.md`, `wb-eval`, `whitebox.bin`, `sealed.json`<br>
**플래그 형식:** `HACTOR{...}`

이 문서는 대회 종료 후 공개하는 전체 풀이입니다. 공식 솔버는 최종 참가자 배포물의
`whitebox.bin`과 `sealed.json`만 읽으며, 생성기·seed·truth·출제자 key를 사용하지 않습니다.

## 0. 실행 방법

```bash
python -m pip install -r requirements.txt
python solve.py ./CRYPTO-02_v8
```

정상 출력의 마지막 줄은 다음과 같습니다.

```text
HACTOR{masked_round_shares_meet_in_the_key_schedule_bridge}
```

## 1. 문제의 핵심

`whitebox.bin`은 AES key를 평문으로 저장하지 않습니다. 입력·출력 외부 인코딩, T-box
출력 share, round-key share, 32×32 bridge가 서로 다른 위치와 mask 아래 저장됩니다.
그러나 129개 calibration과 six self-test, complete trajectory가 같은 hidden encoding을
여러 방향에서 구속합니다.

전체 흐름은 다음과 같습니다.

```text
WB10/CT10 image 파싱
  → 물리 record 순열·whitening 복원
  → 129 calibration으로 외부 affine 인코딩 복원
  → 20개 T-box의 rank-8 동치 확인
  → masked round share 관계 구성
  → 2^16 + 2^16 MITM으로 mu와 AES-128 master key 복원
  → canonical 176바이트 material 구성
  → seal KDF · AES-256-GCM
```

## 2. WB10/CT10 컨테이너

`wb-eval`과 `whitebox.bin`을 함께 분석하면 image 순서를 확인할 수 있습니다.

```text
header → calibration → descriptor → bridge → CT10 → T-box → self-test
```

record는 nonce 기반 permutation으로 섞이고, descriptor whitening과 physical table index,
32비트 word rotation이 적용됩니다. `common.py`의 `decode_whitebox()`는 CRC와 길이를
검증하면서 이 계층을 되돌립니다.

CT10에는 네 topology 후보가 있습니다. 짧은 local KAT만으로는 여러 후보가 살아남지만,
complete 16-byte trajectory와 synthetic seal KAT을 모두 재생하면 하나만 남습니다. 이
선택은 마지막 GCM을 여러 topology로 찍어 보는 것이 아니라 봉인 이전에 결정됩니다.

최종 배포본의 선택된 contract profile ID는 다음과 같습니다.

```text
156
```

## 3. 129개 calibration과 외부 affine encoding

calibration record가 지시하는 논리 bit 위치는 다음 식을 따릅니다.

```text
bit_index = ((slot - 1) * 73 + 19) mod 128
```

128개의 단일 비트 자극과 기준점 하나를 이용하면 logical lane이 physical position 어디로
가는지와 각 byte lane의 affine map을 복원할 수 있습니다.

각 lane에서 얻는 값은 다음과 같습니다.

- 8×8 binary matrix
- base offset 1바이트
- lane→position permutation

최종 lane permutation은 다음과 같습니다.

```text
[0,7,11,13,4,10,9,3,1,8,12,14,5,15,6,2]
```

16개 matrix는 모두 GF(2)에서 rank 8이어야 합니다. 역행렬이 없는 후보를 허용하면
trajectory는 일부 입력에서만 우연히 맞습니다.

## 4. T-box difference와 share 복원

각 T-box에 대해 입력 `x`와 기준 입력의 출력 차이를 비교합니다. AES S-box difference와
32비트 encoded output difference 사이에는 rank-8 linear equivalence가 존재합니다.
공식 솔버는 256개 입력 전체로 이를 확인해 임의의 8점 보간 오답을 제거합니다.

table은 본 table 16개와 anchor table 4개로 나뉩니다.

```text
본 table: q[p] = K[p] XOR mu[p mod 4]
anchor:    r[j] = w4[j] XOR byte_j(H(mu))
```

여기서 `K`는 AES-128 master key, `mu`는 네 바이트 mask입니다. 본 table만 보면 `K`와
`mu`를 분리할 수 없고, anchor와 AES key schedule bridge를 함께 사용해야 합니다.

## 5. AES key schedule bridge와 MITM

AES-128 첫 round key 관계를 사용하면 다음 식을 얻습니다.

```text
K[p] = q[p] XOR mu[p mod 4]

r = K[0:4]
    XOR SubWord(RotWord(K[12:16]))
    XOR Rcon(1)
    XOR H(mu)
```

`mu`의 하위 16비트 65,536개가 만드는 contribution을 표에 저장하고, 상위 16비트
65,536개를 순회해 충돌을 찾습니다. 단순 2^32 전수조사가 아니라 2^16+2^16
meet-in-the-middle입니다.

complete trajectory와 self-test를 다시 실행하면 `mu`와 master key가 정확히 하나 남습니다.
공식 출력의 요약은 다음과 같습니다.

```text
calibrations            = 129
tables                  = 20
tests                   = 6
external ranks          = [8] * 16
masked key bytes unique = 20
bridge mask             = e8ee7c3c
```

## 6. true offset과 canonical material

mask를 찾은 뒤 각 lane의 실제 offset을 계산합니다.

```text
true_offset = base_offset XOR A(mu)
```

complete seal KAT이 고정한 순서대로 logical lane 0부터 15까지 다음을 직렬화합니다.

```text
position_u8 || matrix_rows_8bytes || true_offset_u8
```

lane 하나가 10바이트이므로 `canonical_external`은 160바이트입니다. 여기에 복원한
AES-128 master key 16바이트를 붙이면 `material176`이 됩니다.

```text
material176 = master_key[16] || canonical_external[160]
```

physical table 순서나 matrix의 column-major 표현을 사용하면 KAT이 실패합니다.

## 7. seal KDF와 봉인 해제

`wb-eval --seal whitebox.bin material176` 경로를 역분석하면 KDF 입력이 다음 네 그룹임을
알 수 있습니다.

1. 복원한 master key
2. canonical external encoding blob
3. bridge row를 `u32 little-endian`으로 직렬화한 blob
4. 검증 대상 `whitebox.bin` 전체의 SHA-256

공식 솔버의 `seal_kdf()`는 evaluator와 동일한 serialization을 재현합니다. 이 32바이트
키로 `sealed.json`의 `ciphertext || tag`를 AES-256-GCM 인증 복호화합니다.

## 8. 공개 솔버 구성

- `solve.py`: image 복원, contract 선택, KDF와 GCM 복호화
- `common.py`: WB10/CT10 parser, GF(2) 행렬, trajectory, MITM, seal KDF
- `requirements.txt`: `cryptography`

공식 솔버가 출력하는 중간값은 재현 체크포인트이며 key나 seed를 하드코딩한 값이 아닙니다.
모든 값은 명령행으로 지정한 참가자 디렉터리에서 계산합니다.

## 9. 흔한 오답 경로

- checksum만 고쳐진 잘못된 topology를 채택한다.
- calibration의 physical slot을 logical lane 번호로 그대로 사용한다.
- 8×8 matrix의 bit/row 순서를 뒤집는다.
- T-box 일부 입력만으로 affine equivalence를 결정한다.
- anchor 없이 `q`를 master key로 오인한다.
- `mu`를 2^32로 직접 브루트포스한다.
- canonical material에서 master key와 160바이트 blob의 순서를 바꾼다.
- bridge row를 big-endian으로 직렬화한다.
- image digest를 table span만 해시한다.
- AES-GCM tag를 검증하지 않고 평문 접두사만 찾는다.

최종 플래그는 다음과 같습니다.

```text
HACTOR{masked_round_shares_meet_in_the_key_schedule_bridge}
```
