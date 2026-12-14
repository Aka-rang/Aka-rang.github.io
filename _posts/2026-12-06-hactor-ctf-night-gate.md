---
section: ctf
description: "물류 관문의 세션 기록과 승인 정책을 대조하고 상태가 바뀌는 순서를 분석한다."
title: "야간 관문"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, misc]
tags: [writeup, hactor-ctf, misc]
ctf_event: "2026 HACTOR CTF"
challenge: "야간 관문"
challenge_category: "MISC"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/night-gate.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

**분야:** MISC<br>
**풀이 환경:** VM 및 원격 인스턴스 없음, 제공 파일만으로 로컬 분석

야간 물류 관문에서 세션 검사기와 당일 정책, 정상 세션 예제, 잠긴 보상 봉투가
회수되었습니다. 서로 다른 기록 해석과 승인 전이 규칙을 모두 만족하는 세션을
만들어 보상 봉투를 여세요.

```sh
./gate candidate.ngs policy.bin reward.bin
```

`sample-session.ngs`는 기록 형식을 확인하기 위한 정상 세션이지만 승인 권한은 없습니다.
후보가 승인된 경우에만 내용이 출력되며, 그 밖의 실패는 모두 `REJECT`로 표시됩니다.

제공 파일: `gate`, `policy.bin`, `sample-session.ngs`, `reward.bin`<br>
플래그 형식: `HACTOR{...}`

## 재현

`solve.py`는 `policy.bin`의 CSP와 gate parser의 이중 해석을 복원해 승인 세션을 만든다.
출제자 seed나 정답 세션은 읽지 않는다.

```bash
# 참가자 ZIP을 /tmp/night-gate에 푼 경우
python3 solve.py --directory /tmp/night-gate --output candidate.ngs
chmod +x /tmp/night-gate/gate
/tmp/night-gate/gate candidate.ngs /tmp/night-gate/policy.bin /tmp/night-gate/reward.bin
```

마지막 명령의 출력은 `HACTOR{54d371c09ab682fe40d9e3157ac8b246}`다.

## 의도한 분석 순서

1. `sample-session.ngs`와 `gate`를 이용해 48바이트 헤더, 24바이트 디렉터리,
   CRC/체인 검사를 복원한다.
2. `policy.bin`의 제약 스트림은 헤더의 코덱 바이트로 XOR되어 있다. 이를 푼 뒤
   54개 변수의 domain과 `LIN2/MUL2/SUM3/ORDER/NEQ`를 작은 CSP로 푼다.
   `LIN2(x,x)`는 없으며, 29개 정책 변수는 연결 그래프에서 함께 결정된다.
3. 나머지 25개 변수는 정책만으로 `4^25 = 2^50`개 조합을 남긴다. 각 domain에서
   목표값 위치는 0~3에 7/6/6/6개로 분산되어 있으므로 첫 원소를 고르는 지름길도 없다.
   파서와 실행기에서 확인되는 overlap, generation, phase, coverage 조건을 결합하면
   의미 벡터는 하나다.
4. gate의 공개 `view_shape_ok`에 따라 앞의 세 기록은 mask 3, count 4이고 route/scope만
   사용한다. route/scope가 각각 두 번 나오며 strict 파서는 마지막 값을,
   canonical 파서는 첫 값을 쓴다. strict/canonical fold 두 개와 세 기록을 잇는 relation
   여섯 개를 함께 풀어야 한다. 제한된 48개 후보를 모두 검사하면 해는 하나이며 공식
   솔버도 첫 후보를 고르지 않고 전체 해 개수가 1인지 확인한다.
5. 기록 4와 5는 `[384,544)`, `[496,656)`이다. 교집합은 48바이트이고 양쪽 독립 tail은
   각각 112바이트다. 두 opaque TLV가 공유 구간 중 40바이트를 함께 읽고, 실행기 역시
   그 안의 네 전이를 양 기록에서 관찰한다. 교집합과 tail 길이는 방향형으로 계산되며,
   검사기는 `a0 < b0 < a1 < b1`도 별도로 요구한다. 한 기록을 다른 기록에 완전히
   포함시켜 같은 길이 세 쌍을 만드는 우회는 통과하지 않는다. 세 방향 길이도 정확히
   `112/48/112`여야 하므로 257을 더해 같은 residue를 만드는 우회도 거절된다.
6. 실행 전이는 세 단계다. A는 실패 commit과 rollback, B는 revoke 후 rewrite와 성공
   commit, C는 publish와 attest이다. publish 값은 공개 상태 직렬화의 SHA-256 하위
   16비트이므로 역상이나 추측이 아니라 정방향 계산으로 만든다.
7. 보상 evidence는 54개 canonical fact 뒤에 strict/canonical view 전체, 방향형 교차와
   semantic transaction transcript의 SHA-256을 붙인다. transcript는 공개 event shape의
   owner/action/outcome count, 성공 상태의 최종 live/generation, publish/attest proof만
   보존한다. rollback되는 값, 뒤에서 덮이는 write, revoke 전에 사라지는 write, tx id,
   lane과 독립 write 순서는 정규화된다. 따라서 의미 동치 세션은 모두 같은 WIT2가 되고,
   의미가 다른 세션은 reward 단계 전에 거절된다.
8. 완성 세션을 `./gate candidate.ngs policy.bin reward.bin`에 주면 플래그가 출력된다.

공개 풀이는 이 폴더의 `solve.py`이며 참가자 파일 네 개만 읽는다. 생성기, 정답 파일,
의도 후보를 읽지 않는다. 정책에서 복원한 목표값으로 prefix 후보를 열거하고 relation을
검사한 뒤 이벤트 프레임과 CRC 체인을 계산한다.

## 난도 장치와 공정성

- 정적 ELF는 strip되며 CSP 바이트코드가 XOR 인코딩되어 있다.
- transition 검색은 해시 시작점의 간접 탐색이고, 유효 승인에 기여하지 않는 action 7
  decoy가 섞여 있다.
- ptrace, 시간, 난수, 디버거 감지에 의존하지 않는다.
- reward 키는 canonical semantic vector와 WIT2 semantic transcript, policy digest를 사용한다.
  directory id/tag/aux/slot/generation/bias, epoch, CRC/chain처럼 의미에 영향 없는 표현값은
  witness에서 제외한다. 이벤트는 raw 순서가 아니라 공개 owner/action/outcome count와 최종
  상태 효과로 요약되므로 표현·의미 동치 세션 65개가 같은 플래그를 연다.
- canonical witness는 공개 의미 규칙의 정방향 해시다. 비밀 commitment나 해시 역상은 없다.
  verifier는 65개 의미 동치 변형의 evidence 집합 크기가 실제로 1인지 검사한다.
