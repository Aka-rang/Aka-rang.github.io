---
section: ctf
description: "배송 라벨 미리보기 서비스에서 PHP의 세션 처리 방식과 객체 수명 사이의 관계를 분석한다."
title: "Parcel Desk: 출고되지 않은 소포"
date: 2026-12-06 00:00:00 +0900
categories: [ctf, web]
tags: [writeup, hactor-ctf, web]
ctf_event: "2026 HACTOR CTF"
challenge: "Parcel Desk: 출고되지 않은 소포"
challenge_category: "Web"
toc: true
comments: false
reading_mode: true
render_with_liquid: false
---

[풀이 코드 내려받기](/assets/files/hactor-ctf-2026/parcel-desk.zip) · 솔버와 실행 설명을 함께 담았다.

## 플랫폼 공개 문제 설명

- **제목:** Parcel Desk: 출고되지 않은 소포
- **분야:** Web
- **풀이 환경:** 팀별 원격 서비스, 소스와 Dockerfile을 포함한 로컬 환경 제공
- **제공 파일:** `Parcel-Desk_v1.zip`
- **플래그 형식:** `HACTOR{...}`

> 배송 라벨의 하단 문구를 바꾸고 구형 라벨 미리보기를 사용할 수 있습니다. 자기 소포의 인수증을 발급받으세요. 소스와 Dockerfile이 제공됩니다.
>
> 첨부된 로컬 환경에서 공격 흐름을 재현한 뒤, 같은 방법을 대회 인스턴스에 적용해 실제 플래그를 획득하세요. 로컬의 `LOCAL_TEST{...}` 값은 동작 확인용이며 대회에 제출할 수 없습니다.

## 문제 요약

소포 라벨의 하단 문구는 PHP 세션에 저장된다. 일반 페이지와 구형 미리보기 페이지가 **같은 세션 파일을 서로 다른 session serialization handler로 읽는 것**이 핵심이다. 참가자는 자신이 만든 소포에 `released` 이벤트를 기록시켜 인수증에서 플래그를 받아야 한다.

```bash
python solve.py http://127.0.0.1:8080/
```

솔버는 Python 표준 라이브러리만 사용하며 서버가 발급한 세션과 소포 ID를 매 실행마다 새로 사용한다.

## 취약점 원인

정상 요청은 세션을 `php_serialize` 형식으로 저장한다. 개념적으로 파일은 다음과 같다.

```text
a:N:{ ... s:<len>:"<footer>"; }
```

`legacy-preview.php`는 같은 바이트를 과거의 `php` session handler로 복원한다. 이 형식은 다음처럼 변수 이름과 serialized value를 `|`로 구분한다.

```text
variable_name|serialized_value
```

따라서 세션 배열의 마지막 값인 footer를 `|`로 시작하면, 구형 파서는 footer 앞부분을 새 변수 경계로 보고 그 뒤를 공격자가 만든 직렬화 값으로 해석한다.

복원 가능한 gadget도 공개 코드에 존재한다.

- `ScanBatch::$armed`
- `ScanBatch::$events`
- `ScanBatch::$ledger`
- `EventLedger::$parcelId`
- `ScanBatch::__destruct()`가 armed batch의 이벤트를 ledger에 맡김

## 단계별 풀이

### 1. 자신의 소포와 세션 준비

`GET /index.php`로 세션 쿠키를 받고 `POST /create.php`로 소포를 만든다. 대시보드 HTML의 `data-parcel-id`가 목표 ID다. 다른 사람 소포를 추측할 필요가 없다.

### 2. gadget 객체 직렬화

다음 객체 그래프를 PHP serialization으로 만든다.

```text
ScanBatch {
  armed = true
  events = ["released"]
  ledger = EventLedger { parcelId = <내 소포 ID> }
}
```

모든 속성이 public이므로 private-name mangling이나 클래스 정의 변조가 필요 없다. PHP 문자열의 길이는 문자 수가 아니라 UTF-8 바이트 수다.

### 3. 중복 키로 미리보기 취소를 피하기

구형 미리보기는 복원된 살아 있는 `ScanBatch`를 찾아 `cancel()`한다. 단순히 객체를 배열에 넣으면 destructor 시점에는 `armed=false`가 되어 효과가 없다.

다음 배열은 같은 정수 키 `0`을 두 번 사용한다.

```text
a:3:{
  i:0;<ScanBatch 객체>
  i:0;N;
  i:1;s:0:"";
}
```

두 번째 `i:0`이 첫 객체를 `NULL`로 덮을 때 객체가 **unserialize 도중** 배열에서 제거된다. 이때 소멸자가 먼저 실행되어 `released`를 맡긴다. 복원이 끝난 뒤 미리보기의 cancel 순회에는 객체가 남아 있지 않다.

### 4. 원래 세션의 closing bytes 이용

footer에 실제로 저장할 값은 다음과 같다.

```text
|a:3:{i:0;<ScanBatch>;i:0;N;i:1;s:0:"
```

공격 문자열은 일부러 닫는 `";}`를 쓰지 않는다. 정상 `php_serialize` 세션의 마지막 footer 문자열 뒤에 붙는 원래 바이트가 합쳐져 `s:0:"";}`를 완성한다. 이렇게 해야 양쪽 형식의 전체 바이트가 동시에 유효하다.

### 5. 구형 복원과 인수증 조회

라벨을 저장한 뒤 `GET /legacy-preview.php`를 호출한다. 형식 혼동으로 정상 사용자 ID가 복원되지 않아 최종 응답이 `401`일 수 있다. 그러나 인증 확인보다 먼저 세션 복원과 중복 키 객체 소멸이 끝났으므로 이벤트 효과는 이미 발생했다.

마지막으로 정상 handler로 돌아와 다음을 요청한다.

```text
/receipt.php?id=<내 소포 ID>
```

소포가 released 상태이므로 인수증에서 `HACTOR{...}`를 얻는다.

## 실패하기 쉬운 경로와 함정

- 중복 키 없이 객체를 남겨 두면 preview의 `cancel()`이 batch를 무장 해제한다.
- `__wakeup()` 순서에 의존하는 풀이가 아니다. 핵심은 중복 배열 키로 생기는 참조 제거와 destructor다.
- PHP 직렬화 문자열 길이를 문자 수로 쓰면 비 ASCII 입력에서 파싱이 깨진다.
- 마지막 `s:0:"`를 닫아 버리면 원래 `php_serialize` closing bytes가 남아 전체 구문이 깨진다.
- legacy preview의 `401`을 실패로 오해하기 쉽다. `5xx` parser 오류와 구분해야 한다.
- 다른 소포 ID를 노리는 IDOR가 아니라 자신이 생성한 소포의 상태 전이를 위조하는 문제다.
- legacy preview는 `read_and_close`로 세션을 열어 공격 형식으로 세션 파일을 다시 저장하지 않는다.

## 검증 포인트

참조 솔버는 다음을 확인한다.

1. 소포 생성 응답에서 실제 ID 추출
2. 현재 ID를 넣어 객체 길이를 동적으로 계산
3. 악성 footer 저장 성공
4. legacy preview가 parser `5xx` 없이 끝남
5. 정상 receipt가 플래그 형식의 문자열을 반환

## 플래그 획득 흐름

```text
php_serialize 세션의 마지막 footer 제어
  → 첫 | 뒤를 legacy php handler가 새 serialized value로 해석
  → 중복 i:0 키가 armed ScanBatch를 복원 도중 제거
  → __destruct()가 내 소포에 released 이벤트 기록
  → 정상 receipt 조회
  → HACTOR{...}
```
