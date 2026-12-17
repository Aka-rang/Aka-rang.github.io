# RRSI 방법과 이번 구현의 대응

이 실험은 공식 모듈 일부를 사용하는 프롬프트 전용 축소 구현이다. 전체 공식 RRSI 실행 결과로 표현하지 않는다.

| 원리 | 사용한 코드 | 구현과 한계 |
| --- | --- | --- |
| 가중치 고정 | `Study.pin_model` | digest·양자화·런타임을 실행 전 고정한다. 호출은 같은 로컬 모델로 보낸다. |
| 독립 변경 수의 annealing | `rrsi.schedule.edit_budget` | 6라운드, b_min=1 / b_max=3. 실제 예산은 3,3,3,2,2,2다. 프롬프트 규칙의 add/replace/remove 개수를 센다. |
| 이력 기반 제안 | `rrsi.history.History`, `Study.propose` | 자기 검색의 모든 이전 후보 측정·판정을 요약해 전달한다. 다른 검색, Validation, Test 결과는 제공하지 않는다. |
| 정체 시 탐색 | `rrsi.history.stall_flag` | 정체 여부를 다음 제안의 안내로 제공한다. 프롬프트 밖의 구성 요소를 예약 슬롯으로 강제 탐색하지 않는다. |
| 누수 비평 | `check_rules` + 전용 LLM 비평 | 식별자·관리 파일 접근 문자열 등을 거부하고 같은 모델의 비평을 받는다. 비평 사유는 객관적인 누수 판정과 동일하지 않다. |
| 점수·비용 측정 | `rrsi.evaluate.aggregate` | 정확한 이진 채점, 입력+출력 토큰. 알 수 없는 usage가 생기면 계속 진행하지 않는다. |
| 잡음 보정 | `rrsi.calibrate.calibrate` | H0 3배치 × 20문항 × 2회. 반복 점수가 같을 때 trial bootstrap 대체 경로가 있다. |
| 선택 | `rrsi.selection.select_round` | 잡음 하한, 상대 토큰 비용, shaped rule을 그대로 사용한다. β0=0.1, β1=40, w_s=100, w_c=15, w_n=0.5. |
| novelty | `rrsi.components.novelty` | 프롬프트만 수정하므로 구조적 novelty는 항상 0이다. 새 도구·메모리를 추가했다고 태그하지 않는다. |
| 가지치기 | `rrsi.history.prune_set` | 최근 이득과 제거 제안을 다음 proposer에 제공한다. 독립적인 강제 삭제·재평가 절차는 구현하지 않았다. |
| 최종 선택·시험 | 전용 관리자 코드 | H0/H2/H4/H6를 Validation으로 선택하고 Test 전에 동결한다. 별도 외부 데이터 전이는 수행하지 않았다. |

선택·편집예산·novelty의 수학 코드는 upstream과 동일하다. 복사한 평가·보정·이력 모듈의 파일 저장 부분에는 기존 로컬 원자적 저장 패치가 있으며 `vendor/rrsi-persistence.patch`에서 확인할 수 있다. 범용 `Run.loop`, 공식 proposer/analyst/critic, 코드 편집용 Git worktree는 사용하지 않았다. 각 후보는 JSON과 diff로 격리해 보존한다.

세부 변경은 중단 캠페인의 `implementation/`, `STOPPED.json`, 최종 `engine.lock.json`과 `protocol.lock.json`에 남는다. 최종 시험을 본 뒤 설정이나 하네스를 다시 선택하지 않았다.
