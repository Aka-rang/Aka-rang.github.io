---
section: ctf
description: "두 수신기의 녹음과 펌웨어를 비교해 누락된 신호를 보완하고 마지막 전송 기록을 복원한다."
title: "두 수신기의 마지막 프레임"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, misc]
tags: [writeup, hactor-ctf, misc]
ctf_event: "2026 HACTOR CTF"
challenge: "두 수신기의 마지막 프레임"
challenge_category: "MISC"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/last-frame-of-two-receivers.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

**분야:** MISC<br>
**풀이 환경:** VM 없음, 제공 ZIP만으로 로컬 분석

야간 중계가 끝난 뒤 서로 다른 결과를 보관한 두 수신기의 녹음과 당시 수신기
펌웨어만 남았습니다.

제공된 자료를 분석해 마지막 release 메시지에 대응하는 플래그를 획득하세요.

플래그 형식: `HACTOR{32자리 소문자 16진수}`

## 재현

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python3 solve.py /path/to/MISC-03_v4
```

두 WAV를 함께 사용해야 current/archive chain이 완성된다. 기대 결과는
`HACTOR{30db1109ba16fda3d54c4a91ed45d585}`다. `--mode a` 또는 `--mode b`는
의도적으로 최종 manifest를 만들 수 없다.

## 1. burst와 물리 계층

두 WAV는 16 kHz PCM이고 각각 36개의 burst를 가진다. 각 burst의 첫 training은
`00, 01, 11, 10`을 반복하지만 네 tone과 symbol의 대응은 frame마다 달라진다. training
위치에서 같은 logical symbol의 tone energy를 모으면 그 frame의 유일한 permutation을
얻을 수 있다. training 다음에는 고정 sync와 두 번 반복되는 clear header가 있다.
header는 frame counter와 `counter XOR 0xa7` 두 바이트다.

고정 32 sample 간격으로 전체 burst를 자르면 중간 이후의 pilot가 어긋난다. 수신기마다
clock 변화 구간이 다르고, A와 B에서 서로 다른 symbol 안의 PCM sample block이 빠졌기
때문이다. 펌웨어의 `physical_layout`과 `pilot_symbol` 함수에는 28 data symbol마다
`00, 11, 01, 10` pilot로 재동기하는 규칙이 남아 있다. training, sync와 pilot를
correlation한 위치를 anchor로 잡는다. 인접 anchor 사이의 clock은 선형이므로 symbol
중심을 보간할 수 있고 sample 누락은 pilot 위치의 불연속으로 관측된다.

## 2. 펌웨어 분석

`receiver-fw`는 dummy frame이나 출력 문자열이 없는 stripped x86-64 ELF다. 다음 실제
table과 변환 함수는 서로 독립된 코드로 남아 있다.

1. 52바이트 frame을 MSB-first bit로 바꾸고 constraint length 4, generator `0xf/0xd`인
   rate 1/2 convolutional code로 변환한다. 세 개의 zero tail 뒤 두 pad bit가 붙어 총
   840 bit가 된다.
2. `frame_counter XOR 0xa5`에서 시작하는 8-bit LFSR가 bit를 whitening한다. zero seed의
   대체값은 `0x5d`, feedback mask는 `0xb8`이다.
3. 840 bit를 28×30으로 보고 column별로 읽는다. column `c`의 row rotation은
   `(counter*5 + c*3) mod 28`이다.
4. frame 앞 48바이트에는 IEEE CRC32가 적용되고 결과가 마지막 4바이트 little-endian으로
   저장된다.

수신 symbol에서는 각 bit의 0/1 후보 tone energy 차이를 LLR로 보존한다. 한 수신기의
hard bit를 먼저 결정하면 target frame의 CRC가 모두 실패한다. 같은 clear counter를 가진
A/B burst를 맞추고, deinterleave·dewhitening한 LLR을 더한 뒤 8-state Viterbi decode를
수행한다.

## 3. frame과 fountain 계층

복원되는 52바이트 frame 형식은 다음과 같다.

```text
00  2  magic "R4"
02  1  frame counter
03  1  retransmission
04  1  kind (1=data, 2=manifest, 3=diagnostic)
05  1  equation ordinal 또는 manifest fragment index
06  1  source block count 또는 manifest fragment count
07  1  payload length
08  2  epoch, little-endian
0a  2  session, little-endian
0c  4  fragment group CRC32
10 32  payload area
30  4  frame CRC32
```

이전 session frame과 diagnostic frame도 frame CRC는 통과한다. kind 2 fragment 두 개를
같은 epoch/session/group CRC로 합치면 `R4MF` manifest가 된다. 이전 epoch에도 완전한
manifest와 충분한 equation이 있으므로 frame CRC만으로 현재 자료를 선택하면 안 된다.

kind 1의 32바이트 payload는 조각이 아니라 8개 source block의 XOR equation이다. mask는
frame에 직접 저장되지 않는다. 펌웨어의 `fountain_mask(counter, session)`은
`(session<<16)|(counter<<8)|0xa7`에 xorshift32를 적용하고 두 개 또는 세 개의 block bit를
고른다. 같은 epoch/session/bundle CRC의 equation들을 GF(2) Gaussian elimination하면
8개의 **mixed block**이 나온다.

mixed block을 바로 문자열로 보면 안 된다. `precode_rows(epoch, session)`은 identity
matrix에 160회의 결정적 row XOR·swap을 적용해 invertible dense 8×8 GF(2) matrix를
만든다. 이 matrix를 역으로 풀어야 session source block을 얻는다. 이 단계 때문에 단일
droplet이나 rank가 부족한 부분식에서는 실제 플래그 조각이 노출되지 않는다.

archive epoch의 source는 정상 `R4LG` bundle이다. current epoch의 source는 plaintext가
아니라 `R4DL` delta block이다. 펌웨어의 block permutation
`(index*5+7)&7`과 byte rotation `(index*7)&31`을 적용해 archive block을 변환한 뒤 다음
식을 각 block에 적용한다.

```text
current_block = delta_block XOR transform(archive_block)
```

따라서 current session만으로는 bundle CRC/SHA를 만족할 수 없고 archive만으로는 현재
release에 도달하지 못한다. manifest version 3의 CRC32와 SHA-256은 위 과정을 마친 최종
`R4LG` bundle 전체에만 적용된다.

## 4. R4LG v2 checkpoint state replay

current `R4LG`는 version 2 event log다. 각 variable record의 형식은 다음과 같다.

```text
00  1  low nibble=kind, high nibble=flags
01  2  low 12 bit=sequence, high 4 bit=grant
03 12  previous record hash
0f  1  payload length
10  n  payload
..  4  record body CRC32
```

`chain_hash12`는 모든 record를 포함하는 체인을 검증하고 manifest root는 CHECKPOINT
record를 가리킨다. 그러나 이 포함 체인의 연결 순서와 bundle 저장 순서는 어느 것도
논리 실행 순서가 아니다. CHECKPOINT의 sequence를 기준으로 12비트 modular ordering을
적용하면 다음 순서가 나온다.

```text
0xffd BASE
0xffe GRANT A
0xfff RELEASE A
0x000 REVOKE A
0x001 GRANT B
0x002 RELEASE B
0x003 CHECKPOINT
```

단순 정수 정렬은 REVOKE부터 실행해 실패하고, 저장 순서대로 실행하면 BASE 이전 GRANT가
나와 실패한다. GRANT payload는 sequence와 grant 번호에 대한 `grant_route` 값이어야 하며,
RELEASE는 활성 grant만 참조할 수 있다. REVOKE는 grant를 끄고 그 grant가 선택한 receipt도
취소한다.

BASE부터 각 event의 의미를 적용하면서 `mix_event_accumulator`로 16바이트 상태를 갱신한다.
마지막 활성 grant, 선택된 16바이트 receipt, active grant mask, 마지막 순번, 누산기를
epoch/session과 함께 40바이트로 정규화한다. CHECKPOINT payload는 이 값의 `chain_hash12`와
일치해야 한다.

bundle에 있는 release payload를 단순히 32자리 hex로 출력하거나 첫 release를 고르면 모두
가짜 제출값이 된다. `finalize_receipt`는 검증된 normalized state와 checkpoint를 함께
혼합해 최종 16바이트를 만들며, 그 값을 소문자 hex로 출력한 것만 실제 플래그다. 따라서
실제 플래그 평문은 WAV·펌웨어·복원 bundle 어디에도 저장되지 않는다.

출제 검수에서는 별도 회귀 시험으로 current-only, archive-only, no-precode, no-delta 외에도
저장 순서 재생, 12비트 wrap 미처리, revoke 생략, 첫 release 선택, checkpoint 생략·변조,
직접 후보 제출, 가짜 chain root가 모두 실패하고 전체 checkpoint 경로만 성공하는지 확인했다.

참조 구현은 `solve.py`다. `--mode a`와 `--mode b`는 모두 current manifest를 만들지
못하고, 기본 `both`만 성공해야 한다.
