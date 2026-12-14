---
section: ctf
description: "순서가 섞인 출고 기록과 단말의 잔류 자료를 대조해 표찰의 원문을 복원한다."
title: "뒤집힌 표찰: 잔류 상태"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, misc]
tags: [writeup, hactor-ctf, misc]
ctf_event: "2026 HACTOR CTF"
challenge: "뒤집힌 표찰: 잔류 상태"
challenge_category: "MISC"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/flipped-labels.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

**분야:** MISC<br>
**풀이 환경:** 별도 VM 및 원격 인스턴스 없음

야간 출고 중 표찰 단말이 보정 작업을 마치지 못한 채 재부팅되었습니다. 서로 다른
배치의 스캔 결과가 한 목록에 섞였고, 단말 펌웨어와 잔류 진단 자료만 회수되었습니다.
목록의 물리 순서는 실제 출고 순서를 보존하지 않습니다.

제공된 `terminal-fw`, `labels.csv`, `terminal-scan.bin`을 분석해 잔류 자료의 최종 검증
경로를 재현하고 출고 표찰의 원문을 복원하세요.

플래그 형식: `HACTOR{32자리 소문자 16진수}`

## 재현

`solve.py`는 참가자 ZIP의 `labels.csv`, `terminal-fw`, `terminal-scan.bin`만 읽는다.
세 파일을 푼 디렉터리를 넘기면 각 group의 유일한 mode, 세 route, canonical raw,
FINAL_MAP commitment를 검증하고 플래그를 출력한다.

```bash
python3 solve.py --input-dir /path/to/MISC-01_v9 --json
```

최종 플래그는 `HACTOR{05e4fb1370e9d23f2f1001b0461524e2}`다.

## 설계 목적

v8은 key chain 병목을 해결했지만 최종 schedule과 facts를 조립하는 규칙 일부가 TVEC의
고정 layout과 참조 parser에 기대고 있었다. v9은 KMAP/RUL9의 `FINAL_MAP`과
self-describing TV9 directory로 이 규칙을 참가자 파일 안에서 완전히 증명할 수 있게
한다. 최종 명령은 잘못된 정렬로도 형식상 플래그를 출력하지 않고 D/S/F commitment를
모두 확인한 뒤에만 정답을 반환한다.

## 공개 형식

- KMAP: CRC32로 보호된 ASCII schema와 192바이트 RUL9 descriptor
- TVEC: 16바이트 header, 10개의 16바이트 directory entry, tag payload, trailing CRC32
- FINAL_MAP:
  - domain: TVEC `PUBLIC_DOMAIN` 24바이트
  - schedule: GRPS entry 물리 순서 → 각 entry의 저장된 token slot 순서 → winning mode u8
  - facts: canonical `raw[16:64]`, `(group_id, token)` 오름차순,
    `LE16(gid)|LE32(token)|LE16(48)|payload48` framing 뒤 SHA-256
  - flag: `SHA256(domain|schedule|facts)[:16]`
- commitment:
  `SHA256("MISC01-V9/FINAL\0"|tag|LE32(length)|value)`, tag는 D/S/F
- root: `SHA256("MISC01-V9/FINAL/ROOT\0"|D|S|F)`

## 풀이 흐름

1. TSN9 section directory에서 KMAP을 찾고 CRC32를 확인한다. KEYV, BSEQ route,
   carrier/canonical, TVEC tag 및 FINAL_MAP schema를 읽는다.
2. CALB와 RUL9 mode descriptor로 세 mode의 역변환과 rolling state를 구현한다.
3. 각 GRPS entry에서 `3^4` mode를 열거한다. GRPS checksum과 BSEQ window의 교집합은
   entry마다 정확히 하나다.
4. schedule은 이 winning mode들을 GRPS가 저장된 물리 순서와 token slot 순서 그대로
   이어 붙여 36바이트로 만든다. group ID나 token으로 정렬하지 않는다.
5. winning raw는 아직 carrier다. BSEQ의 `key_start`, `key_final`, `start_link`와 KMAP의
   pad CRC32, SHA-256 stream, CRC32→mix32 update를 구현한다. KEYV KAT로 식을 검증한다.
6. link-only 후보는 batch별 2개다. pad, 복원된 batch/sequence, final key state와 BIND를
   적용하면 batch별 하나만 남고 36개의 canonical raw를 얻는다.
7. facts는 canonical payload48을 `(group_id, token)`으로 정렬하고 FINAL_MAP의 8바이트
   header와 함께 frame해 SHA-256 한다.
8. TVEC directory와 CRC를 검증하고 PUBLIC_DOMAIN, D/S/F, root를 읽는다. 계산한 domain,
   schedule, facts commitment 및 root가 모두 일치하는지 확인한다.
9. `terminal-fw final terminal-scan.bin <domain> <schedule.bin> <facts>`를 실행하면 같은
   검증 뒤 최종 `HACTOR{32hex}`를 출력한다.

## 의도적으로 거절되는 해석

- schedule을 batch/sequence, CSV, global token, group/token으로 정렬
- GRPS entry 순서는 유지하면서 entry 내부 token을 정렬
- facts에 carrier payload, header16, full64 또는 무프레이밍 사용
- facts를 batch/sequence나 CSV 순서로 정렬
- domain/schedule/facts의 zero, ff, 1-bit 변형
- TVEC CRC, D/S/F commitment 또는 root 변조

모두 최종 명령에서 동일한 `REJECT`와 nonzero 종료 코드가 나온다.

## 솔버 독립성

공개한 `solve.py`는 생성기, seed, 미리 계산한 정답을 읽지 않는다. 참가자 ZIP의
세 파일만 입력으로 사용해 각 후보의 checksum·BSEQ·BIND·TVEC commitment를 정방향으로
검증하고, 유일하게 남는 canonical state에서 플래그를 계산한다.
