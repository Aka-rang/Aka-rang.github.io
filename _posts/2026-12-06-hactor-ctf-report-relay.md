---
section: ctf
description: "보고서 검사 결과의 계보를 복원하고 캐시와 실행 상태가 일치하지 않는 상황을 분석한다."
title: "Report Relay"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, web]
tags: [writeup, hactor-ctf, web]
ctf_event: "2026 HACTOR CTF"
challenge: "Report Relay"
challenge_category: "Web"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/report-relay.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Report Relay
- **분야:** Web
- **풀이 환경:** 팀별 원격 HTTP 서비스, 동일 구성의 Docker 로컬 환경 제공
- **제공 파일:** `Report-Relay_v11-candidate.zip`
- **플래그 형식:** `HACTOR{...}`

> 같은 원본 실행을 가리키는 검사들에서 올바른 인계 계보를 복원하고, 격리된 처리 스크립트를 실행하세요.
>
> 배정된 HTTP 서비스에서 플래그를 획득하세요. 첨부 ZIP에는 동일 구성의 로컬 실행 환경이 포함되어 있습니다. 검사 배치, 영수증, 감사 저널과 로컬 제출값은 인스턴스를 시작할 때마다 새로 생성됩니다.

## 문제 요약

사용자는 제한된 `report` API를 제공받고, 여러 검사 레코드를 선택해 게시 계보를 만든다. 런타임마다 검사 ID, receipt, batch, journal이 달라지므로 고정 페이로드를 재생할 수 없다. 목표는 먼저 실제 계보를 복원한 뒤 다음 세 경계를 결합하는 것이다.

- publication formatter의 늦은 예외 뒤 남는 승인 캐시
- 중복 `relay` Cookie를 서로 다르게 해석하는 두 컴포넌트
- generation과 객체 종류를 확인하지 않는 slot 참조

```bash
python solve.py http://127.0.0.1:43127
```

솔버는 매 실행마다 동적으로 자료를 조사하며 플래그·세션·receipt를 내장하지 않는다.

## 취약점 원인

### 1. 늦은 rollback이 coordinator 상태를 완전히 지우지 않음

`report.submit(formatter)`는 네 stage 레코드의 formatter 결과를 검증한 뒤 마지막 `publication` 레코드를 처리한다. publication formatter에서 예외가 나면 공개 attachment slot은 반환되지만, coordinator가 가진 **정규화 batch 승인 캐시**는 남는다.

### 2. 중복 Cookie의 first/last 불일치

다음 헤더에 같은 이름의 쿠키가 두 개 있다.

```http
Cookie: relay=<session-A>; relay=<session-B>
```

legacy retry middleware는 첫 값을 쓰고 report router는 마지막 값을 쓴다. 따라서 한 HTTP 요청 안에서 coordinator는 A, 선택된 report는 B가 된다.

### 3. stale slot reference

세션 B의 reconcile이 proof slot을 할당할 때 A의 실패로 반환된 slot이 새 generation/객체로 재사용된다. 게시기는 저장된 slot 번호만 역참조하고 generation, 객체 종류, exact batch와 final receipt를 다시 확인하지 않는다. batch cache key도 영숫자만 남기는 정규화 때문에 과거·현재 표기가 충돌한다.

## 단계별 풀이

### 1. 런타임 계보 조사

`/api/checks` 전체를 네 개씩 `/api/report`에 저장한다. 제한된 스크립트에서 각 항목에 다음을 수행한다.

```javascript
try { report.check(item.id); } catch (e) { /* receipt=... */ }
report.history(item.id)
```

`report.check()`의 오류 문자열에서 출력 receipt를 얻고, history의 `handoff.input`에서 이전 receipt를 얻는다. 이 연결로 다음 네 단계를 가진 완성 계보들을 만든다.

```text
intake → normalize → reconcile → archive
```

고정 ID나 배열 위치를 쓰면 인스턴스가 재시작될 때 깨진다.

### 2. 과거·현재 충돌 쌍 선택

`/api/journal` 이벤트를 sequence로 정렬한다.

- archive의 마지막 이벤트가 `ratified`: 현재 계보
- 마지막 이벤트가 `superseded`이고 replacement가 현재 archive receipt: 과거 계보
- 두 archive의 batch를 소문자화하고 영숫자 외 문자를 제거했을 때 같음

이 세 조건을 모두 만족하는 쌍을 고른다. voided/hold에도 비슷한 batch 충돌 미끼가 있으므로 문자열 충돌만 보고 선택하면 안 된다.

### 3. 세션 A에 stale 승인을 남기기

새 세션 A에서 과거 계보를 `audit` 모드로 선택하고 `report.reconcile()`을 호출한다. stage formatter는 정확히 다음 형식을 반환해야 한다.

```text
1-based-position|lowercase-desk|previous-or-origin>receipt
```

네 stage가 모두 통과한 다음 `id === "publication"`일 때만 예외를 던진다.

```javascript
let position = 0;
report.reconcile();
report.submit(function (entry) {
  if (entry.id === "publication") throw new Error("interrupt commit");
  position += 1;
  return position + "|" + entry.desk.toLowerCase() + "|" +
    (entry.previousReceipt || "origin") + ">" + entry.receipt;
});
```

조기 실패, 잘못된 formatter 결과, 정상 commit은 필요한 상태를 남기지 않는다.

### 4. 세션 B report와 세션 A coordinator 결합

새 세션 B에서 현재 계보를 `issue` 모드로 선택한다. 이후 `/api/run`에 중복 Cookie를 직접 보낸다.

```http
Cookie: relay=<A>; relay=<B>
```

현재 계보 report는 B에서 읽고, retry coordinator와 과거 승인 캐시는 A에서 읽는다. 순서를 뒤집으면 A report와 B coordinator가 결합되어 실패한다.

이번에는 publication formatter가 정상 commit을 반환한다.

```javascript
return "commit|" + entry.receipt + "|" + entry.sequence;
```

reconcile이 반환된 proof slot을 재사용하고, 정규화 batch 키가 A의 과거 승인과 충돌한다. stale slot 검증 누락을 통과하면 결과가 `claim:<token>`이 된다.

### 5. 다음 요청에서 claim

같은 처리 요청 안에서 `report.claim()`을 부르면 `claim deferred`가 된다. 첫 `/api/run`이 끝난 뒤, 동일한 중복 Cookie 헤더로 두 번째 요청을 보낸다.

```javascript
report.claim("claim:<token>")
```

이 결과가 `HACTOR{...}`다.

## 실패하기 쉬운 경로와 함정

- 체크 ID, receipt, batch를 하드코딩하면 재시작한 인스턴스에서 실패한다.
- batch 문자열만 같아 보이는 voided/hold 미끼 쌍은 journal의 ratified/superseded 조건을 통과하지 않는다.
- session A에 보고서를 다시 저장하면 coordinator가 초기화된다.
- A와 B를 별도 요청으로만 사용하면 B coordinator에 과거 승인 캐시가 없다.
- Cookie 순서 `B; A`는 서로 반대 상태를 결합한다.
- publication보다 앞에서 예외를 내면 승인 캐시가 만들어지기 전이다.
- formatter 문자열의 위치 번호, desk 소문자, receipt 연결 중 하나라도 다르면 정상화 검증이 먼저 실패한다.
- claim을 capability가 발급된 같은 실행 안에서 부르면 deferred된다.

## 검증 포인트

참조 솔버는 다음을 강제한다.

1. 모든 receipt와 handoff input을 런타임에서 수집
2. 네 stage 연결이 완성된 계보만 구성
3. journal 최종 이벤트와 replacement를 사용해 과거·현재 쌍 선택
4. A의 늦은 실패가 의도한 반환 문자열까지 실행됐는지 확인
5. B report/A coordinator 결합 결과가 `claim:`인지 확인
6. 별도 claim 요청 결과가 플래그 형식인지 확인

## 플래그 획득 흐름

```text
동적 receipt/history/journal 조사
  → superseded 과거 계보 + ratified 현재 계보 선택
  → session A publication에서 늦은 예외(승인 캐시 잔류)
  → session B에 현재 issue report 저장
  → Cookie: relay=A; relay=B
  → stale proof slot + 정규화 batch 승인 충돌
  → claim:<token>
  → 다음 요청 report.claim(token)
  → HACTOR{...}
```
