---
section: technology
title: "IDS와 IPS의 동작 원리와 유형 및 운영 방법"
description: "IDS와 IPS의 배치 방식과 탐지 원리, 오탐·미탐을 평가하는 기준을 정리하고 Suricata 규칙 예시로 경보와 차단의 차이를 살펴본다."
date: 2026-12-02 00:00:00 +0900
categories: [study, security]
tags: [hskf, ids, ips, network-security, suricata]
study_collection: "HSKF 3기"
study_category: "보안 동향·개념"
toc: true
comments: false
reading_mode: true
mermaid: true
---

인터넷에 공개된 서비스는 정상적인 이용자가 접근할 수 있어야 한다. 그러나 서비스가 허용한 통신 경로로 공격 요청이 들어올 수도 있다. 통신을 허용할지 결정하는 정책과, 그 통신에서 어떤 활동이 일어나는지 분석하는 기능을 함께 고려해야 하는 이유다.

IDS와 IPS는 이러한 활동을 분석하는 대표적인 보안 기술이다. **IDS는 침입 징후를 탐지해 기록과 경보를 제공하고, IPS는 탐지 결과를 바탕으로 트래픽이나 동작을 차단할 수 있다.** 네트워크 제품에서는 같은 탐지 엔진을 배치 방식과 실행 모드에 따라 IDS 또는 IPS로 운영하기도 한다. [2](https://docs.manage.security.cisco.com/cdfmc/c_network_analysis_and_intrusion_policy_basics_snort3.html) [12](https://docs.snort.org/start/inspection)

두 기술을 이해할 때는 세 가지 질문을 구분하면 좋다. **어디에서 관찰하는가, 무엇을 근거로 탐지하는가, 탐지 후 무엇을 하는가**이다. 이 글에서는 이 구분을 중심으로 동작 원리, 유형, 활용 방법과 운영상의 한계를 살펴본다.

## 1. IDS와 IPS의 기본 개념

### 1-1. IDS 침입 탐지 시스템

IDS는 Intrusion Detection System의 약자로, 관찰한 활동에서 공격이나 보안 정책 위반의 징후를 찾는 시스템이다. 네트워크 IDS는 트래픽을 분석하고 의심스러운 사건의 정보를 기록해 관리자에게 알린다. [2](https://docs.manage.security.cisco.com/cdfmc/c_network_analysis_and_intrusion_policy_basics_snort3.html)

예를 들어 웹 서버로 들어오는 요청이 특정 공격 탐지 규칙에 일치하면, 해당 요청의 출발지와 목적지, 발생 시각, 규칙 이름 등을 경보에 남길 수 있다. 이 경보는 조사의 출발점이다. 요청이 실제 취약점을 악용했는지, 서버에서 어떤 일이 발생했는지는 응답과 서버 기록을 함께 확인해야 한다.

### 1-2. IPS 침입 방지 시스템

IPS는 Intrusion Prevention System의 약자다. 탐지 결과와 정책에 따라 문제의 트래픽을 폐기하거나 연결을 거절하는 등 통신에 개입할 수 있다. 네트워크 IPS는 일반적으로 실제 통신이 통과하는 인라인 경로에서 동작한다. [4](https://docs.suricata.io/en/suricata-8.0.8/ips/ips-concept.html) [5](https://docs.suricata.io/en/suricata-8.0.8/rules/intro.html)

IPS라고 해서 모든 경보를 차단하는 것은 아니다. 같은 장비에서도 어떤 규칙은 경보만 발생시키고, 다른 규칙은 차단하도록 설정할 수 있다. 따라서 제품 이름뿐 아니라 **배치 위치, 실행 모드, 적용된 규칙의 조치**를 함께 확인해야 한다.

IDS와 IPS를 묶어 IDPS, 즉 Intrusion Detection and Prevention System이라고 부르기도 한다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

### 1-3. 두 기술의 차이

아래 표는 복사된 트래픽을 관찰하는 패시브 네트워크 IDS와 실제 통신 경로에 놓인 인라인 네트워크 IPS를 비교한 것이다. 호스트 기반 시스템의 구성은 뒤에서 별도로 살펴본다. [3](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/device-config/740/management-center-device-config-74/interfaces-settings-ifcs-ips.html) [4](https://docs.suricata.io/en/suricata-8.0.8/ips/ips-concept.html)

| 비교 항목 | 패시브 네트워크 IDS | 인라인 네트워크 IPS |
| --- | --- | --- |
| 중심 역할 | 의심 활동 탐지와 조사 지원 | 탐지 결과에 따른 통신 통제 |
| 관찰하는 트래픽 | 미러링이나 TAP 등으로 전달받은 복사본 | 실제로 통과하는 트래픽 |
| 대표 조치 | 기록과 경보 | 기록과 경보, 정책에 따른 폐기와 거절 |
| 오탐의 주요 영향 | 분석 업무 증가 | 정상 통신 차단과 서비스 영향 |
| 장애의 주요 영향 | 감시 공백 | 장애 정책에 따라 통신 중단 또는 검사 우회 |
| 도입 시 확인할 점 | 필요한 트래픽의 가시성 | 가시성, 차단 정확성, 처리 성능과 가용성 |

표의 차이는 배치 구조에서 나온다. IPS의 차단 기능이 필요한 환경도 있고, 서비스 영향을 최소화하면서 관찰과 분석을 우선해야 하는 환경도 있다. 운영 목적에 맞춰 두 방식을 조합할 수 있다.

## 2. 네트워크에서의 배치와 동작

### 2-1. 복사본을 관찰하는 IDS

스위치의 SPAN 또는 포트 미러링은 선택한 트래픽의 복사본을 감시 포트로 전달하는 기능이다. 네트워크 TAP은 통신 링크에서 관찰용 트래픽을 분리해 제공하는 장치다. IDS는 이렇게 받은 트래픽을 분석할 수 있다. [3](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/device-config/740/management-center-device-config-74/interfaces-settings-ifcs-ips.html)

아래는 구조를 단순화한 예시다. 실선은 실제 서비스 통신이고, 점선은 IDS에 전달되는 복사본이다.

```mermaid
flowchart LR
    C["클라이언트"] --> S["스위치"]
    S --> V["서버"]
    S -. "트래픽 복사" .-> D["IDS 센서"]
    D --> A["경보와 조사"]
```

이 구성에서는 원래 요청과 IDS의 분석이 별도 경로로 진행된다. IDS가 의심 요청을 발견했을 때 원래 요청은 이미 서버에 도달했을 수 있다.

탐지 시스템도 외부 방화벽이나 스위치와 연동해 후속 통신을 제한할 수 있다. 실제로 Zeek는 직접 패킷을 폐기하지는 않지만 외부 네트워크 장비와 연동하는 API를 제공한다. **복사본을 분석한 뒤 수행하는 대응과, 원래 패킷의 전달 여부를 결정하는 인라인 차단은 구분해야 한다.** [13](https://docs.zeek.org/en/current/about/what.html)

### 2-2. 실제 통신을 통제하는 IPS

인라인 IPS에서는 보호할 통신이 검사 경로를 통과한다. 엔진이 트래픽을 분석하고 적용된 정책에 따라 통과 또는 차단을 결정한다. Suricata는 브리지 방식의 AF_PACKET과 라우팅 경로의 NFQUEUE 등 여러 방식으로 인라인 구성을 지원한다. [9](https://docs.suricata.io/en/suricata-8.0.8/ips/setting-up-ipsinline-for-linux.html)

```mermaid
flowchart TB
    C["클라이언트"] --> I["IPS 검사"]
    I --> P{"적용 정책"}
    P -->|"통과"| V["서버"]
    P -->|"차단"| D["패킷 폐기 또는 연결 거절"]
```

이 그림은 차단 지점을 보여주는 개념도다. 스트림을 분석하는 실제 엔진에서는 판단에 필요한 데이터가 모이는 시점과 검사 범위가 중요하다. 일부 데이터가 이미 전달됐을 수 있으므로, 특정 요청을 차단했다는 기록만으로 세션 전체에서 아무 일도 일어나지 않았다고 판단해서는 안 된다. [4](https://docs.suricata.io/en/suricata-8.0.8/ips/ips-concept.html)

## 3. 트래픽을 분석하는 과정

네트워크 IDS/IPS는 받은 패킷을 그대로 문자열 목록과 비교하는 데 그치지 않는다. 일반적으로 패킷을 해석하고 통신 상태를 구성한 뒤, 그 결과에 탐지 규칙을 적용한다. Cisco도 네트워크 분석 단계의 디코딩과 전처리, 그 이후의 침입 규칙 검사를 구분한다. [2](https://docs.manage.security.cisco.com/cdfmc/c_network_analysis_and_intrusion_policy_basics_snort3.html)

### 3-1. 트래픽 수집과 패킷 해석

센서는 지정한 인터페이스나 수집 경로에서 패킷을 받는다. 이후 IP 주소, 포트, 프로토콜 등 패킷의 구조를 해석한다. 이 단계에서 트래픽이 누락되면 이후 분석도 불완전해진다.

### 3-2. 흐름 추적과 재조립

하나의 요청이 여러 TCP 세그먼트로 나뉘어 전달될 수 있다. 분석 엔진은 연결 상태를 추적하고 데이터를 재조립해 애플리케이션이 처리하는 내용에 가깝게 검사한다. Suricata는 재조립된 TCP 스트림을 대상으로 하는 규칙과 애플리케이션 프로토콜 규칙을 지원한다. [5](https://docs.suricata.io/en/suricata-8.0.8/rules/intro.html)

예를 들어 검사할 문자열의 앞부분과 뒷부분이 서로 다른 세그먼트에 들어 있다면, 각 패킷을 따로 검색하는 것만으로는 전체 문자열을 찾기 어렵다. 재조립은 이러한 분석 공백을 줄이기 위한 과정이다.

### 3-3. 애플리케이션 프로토콜 분석

HTTP라면 메서드, URI, 헤더, 본문처럼 의미가 다른 필드를 구분한다. Suricata의 HTTP 규칙은 이러한 필드별 버퍼를 선택해 검사할 수 있다. [6](https://docs.suricata.io/en/suricata-8.0.8/rules/http-keywords.html)

이렇게 구분해야 “문서 본문에 등장하는 문자열”과 “실제 요청 URI에 들어 있는 문자열”을 서로 다른 조건으로 판단할 수 있다. 정상 사용자가 보안 기술 문서를 업로드한 상황을 생각해 보면, 검사 위치를 구분하는 이유를 이해하기 쉽다.

### 3-4. 규칙 적용과 결과 기록

엔진은 주소와 방향, 프로토콜, 내용, 연결 상태 등의 조건을 평가한다. 규칙이 일치하면 설정된 조치를 적용하고 필요한 경보를 남긴다. Snort의 flowbits처럼 같은 세션에서 앞서 관찰한 상태를 후속 규칙의 조건으로 사용하는 기능도 있다. [11](https://docs.snort.org/rules/options/non_payload/flowbits)

따라서 분석 과정은 **수집한 데이터를 의미 있는 통신으로 해석하고, 그 맥락에 탐지 조건과 대응 정책을 적용하는 과정**으로 이해할 수 있다.

## 4. 무엇을 기준으로 공격을 탐지하는가

탐지 위치와 탐지 방식은 서로 다른 분류다. 네트워크 기반 시스템에서도 여러 탐지 방식을 함께 사용할 수 있다. NIST SP 800-94는 대표적인 방법으로 시그니처 기반 탐지, 이상 기반 탐지, 상태 기반 프로토콜 분석을 설명한다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

### 4-1. 시그니처 기반 탐지

시그니처 기반 탐지는 미리 정의한 공격 특징이나 조건과 관찰한 활동을 비교한다. 조건에는 특정 바이트 패턴뿐 아니라 프로토콜 필드와 세션 상태 등이 포함될 수 있다. 현대 규칙 엔진의 기능을 “패킷 하나에서 문자열만 찾는 방식”으로 한정하면 실제 동작을 충분히 설명하기 어렵다. [5](https://docs.suricata.io/en/suricata-8.0.8/rules/intro.html) [11](https://docs.snort.org/rules/options/non_payload/flowbits)

가령 “외부에서 웹 서버로 들어오는 HTTP 요청 중 특정 URI 패턴과 헤더 조건이 동시에 나타날 때 경보”라는 규칙을 생각할 수 있다. 탐지 이유를 규칙과 연결해 설명하기 쉽다는 장점이 있다.

반면 규칙이 너무 넓으면 정상 요청까지 탐지하고, 너무 좁으면 변형된 요청을 놓칠 수 있다. 규칙 수를 늘리는 것만큼 보호할 서비스에 맞는 조건을 선택하는 일이 중요하다. [16](https://secure.cisco.com/secure-firewall/docs/threat-protection-best-practices)

### 4-2. 이상 기반 탐지

이상 기반 탐지는 평소 활동을 나타내는 기준선과 현재 활동을 비교한다. 접속량, 통신 대상, 시간대 등에서 큰 변화가 나타나면 의심 대상으로 볼 수 있다. 알려진 공격 서명이 없어도 변화를 포착할 수 있지만, 정상적인 업무 변화도 경보를 만들 수 있다. 기준선에 악성 활동이 포함되거나 공격이 평소 활동과 유사하면 놓칠 가능성도 있다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

다음은 원리를 설명하기 위한 가정이다. 한 서버가 평소에는 정해진 두 서버와 통신했는데, 갑자기 수십 개의 새로운 내부 주소에 접속하기 시작했다. 이는 조사할 만한 변화다. 그러나 신규 서비스 배포인지 공격자의 내부 탐색인지는 별도 확인이 필요하다.

이상 탐지가 반드시 머신러닝을 뜻하는 것은 아니다. 통계적 기준선과 임계값도 사용할 수 있다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

### 4-3. 상태 기반 프로토콜 분석

상태 기반 프로토콜 분석은 현재 통신 상태에서 해당 메시지나 명령이 프로토콜의 정상 절차에 맞는지 확인한다. 조직의 평소 사용량을 기준으로 하는 이상 탐지와 비교 기준이 다르다. 다만 정상 형식을 지킨 공격이나 구현 차이 때문에 탐지가 어려워질 수 있다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

예를 들어 어떤 프로토콜이 인증 완료 후에만 특정 명령을 허용한다고 가정하자. 인증 상태를 추적하면서 그 전에 해당 명령이 등장하는지 확인하는 것이 상태를 고려한 분석이다. 단순히 “어느 포트로 연결했는가”를 확인하는 것보다 더 많은 문맥이 필요하다.

### 4-4. 탐지 방법의 비교

아래는 각 방법을 학습할 때 확인할 질문이다.

| 방법 | 판단의 출발점 | 규칙 또는 모델을 검토할 질문 |
| --- | --- | --- |
| 시그니처 기반 | 정의된 특징과 조건 | 어떤 조건이 일치했으며 정상 요청도 같은 조건을 만족하는가 |
| 이상 기반 | 평소 활동과의 차이 | 기준선이 현재 업무를 대표하며 변화의 이유를 설명할 수 있는가 |
| 상태 기반 프로토콜 분석 | 프로토콜 절차와 현재 상태 | 엔진과 실제 서버가 메시지를 같은 의미로 해석하는가 |

이 구분은 운영 판단을 위한 정리다. 실제 엔진에서는 프로토콜 분석 결과를 시그니처의 조건으로 사용하는 등 여러 방법이 결합될 수 있다.

## 5. 관찰 대상과 분석 특성에 따른 유형

NIST SP 800-94는 IDPS를 네트워크 기반, 호스트 기반, 무선, 네트워크 행위 분석의 네 범주로 설명한다. 이는 관찰 위치만으로 서로 완전히 나뉘는 분류는 아니다. 네트워크 행위 분석도 네트워크 트래픽을 다루므로 관찰 대상과 분석 특성을 함께 이해해야 한다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

| 유형 | 주로 관찰하는 대상 | 활용 예 |
| --- | --- | --- |
| 네트워크 기반 NIDS와 NIPS | 관찰 지점의 네트워크 통신 | 서버 접근이나 의심 연결 탐지 |
| 호스트 기반 HIDS와 HIPS | 개별 호스트의 활동 | 파일 변경 탐지나 호스트 동작 통제 |
| 무선 WIDS와 WIPS | 무선 통신과 장치 | 비인가 AP 등의 징후 탐지 |
| 네트워크 행위 분석 NBA | 통신 흐름과 행위 변화 | 비정상적인 접속이나 전송 패턴 탐지 |

### 5-1. 네트워크 기반과 호스트 기반의 차이

네트워크 관찰은 “어떤 시스템이 어디에 접속했는가”를 파악하는 데 유용하다. 그러나 센서가 보는 경로 밖의 통신은 알 수 없다. 예를 들어 인터넷 경계에만 센서를 배치했다면 같은 내부 구간에서 끝나는 통신은 그 센서를 지나지 않을 수 있다. 센서 위치를 정할 때 실제 통신 경로를 확인해야 한다. [3](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/device-config/740/management-center-device-config-74/interfaces-settings-ifcs-ips.html)

호스트 관찰은 해당 서버 안에서 발생한 변화에 접근한다. Wazuh의 파일 무결성 모니터링은 파일 생성, 수정, 삭제 정보를 수집하는 기능의 예다. [14](https://documentation.wazuh.com/current/user-manual/capabilities/file-integrity/how-it-works.html)

두 관점을 함께 사용하는 상황을 가정해 보자. 네트워크 센서는 웹 서버로 들어온 의심 요청을 기록하고, 호스트 센서는 그 이후 웹 서비스 디렉터리에 새 파일이 생성된 것을 기록한다. 시간과 대상 호스트를 맞춰 보면 각 기록을 따로 볼 때보다 조사할 근거가 늘어난다. 다만 두 사건이 가깝게 발생했다는 사실만으로 인과관계가 확정되는 것은 아니다.

HIPS는 제품과 구현에 따라 프로세스 실행이나 파일 접근 같은 호스트 내부 동작을 허용하기 전에 검사하고 제한할 수 있다. [1](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

파일 변경을 발견한 것과 파일 쓰기를 실행 전에 막은 것은 다르다. Wazuh의 Active Response처럼 경보 후 스크립트를 실행하는 대응도 있으므로, **사전 통제인지 사건 발생 후 대응인지**를 구분해야 한다. [15](https://documentation.wazuh.com/current/user-manual/capabilities/active-response/)

## 6. 장점과 한계

### 6-1. IDS의 장점과 한계

패시브 IDS는 실제 통신 경로에서 떨어져 관찰할 수 있다. 따라서 새로운 규칙이 어떤 경보를 만드는지 확인하거나, 사건 발생 후 분석할 통신 정보를 확보하는 용도로 활용하기 좋다. 네트워크 연결과 애플리케이션 로그를 남기는 Zeek의 접근도 이런 조사와 분석에 도움이 된다. [13](https://docs.zeek.org/en/current/about/what.html)

이 방식의 한계는 경보 이후의 대응이 별도로 필요하다는 점이다. 탐지 담당자가 경보를 확인하지 않거나, 조사에 필요한 서버 기록이 없으면 경보가 실제 대응으로 이어지기 어렵다. 자동 대응을 연동했다면 그 대응이 정상 업무에 미치는 영향도 평가해야 한다.

### 6-2. IPS의 장점과 한계

IPS는 판단과 차단 사이의 대응 시간을 줄일 수 있다. 적용한 규칙이 특정 공격 트래픽을 정확히 식별하면, 해당 트래픽이 검사 지점을 넘어가는 것을 제한할 수 있다. [4](https://docs.suricata.io/en/suricata-8.0.8/ips/ips-concept.html)

그 대신 오탐이 정상 통신의 차단으로 이어질 수 있다. 처리 부하와 장애 정책도 서비스 운영에 영향을 준다. 보안 장비 자체가 업무 통신의 경로에 포함된다는 점을 고려해야 한다. [3](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/device-config/740/management-center-device-config-74/interfaces-settings-ifcs-ips.html)

따라서 장단점은 다음과 같이 연결된다.

| 판단 요소 | 얻을 수 있는 효과 | 함께 부담해야 할 운영 과제 |
| --- | --- | --- |
| 탐지 범위 확대 | 더 많은 활동을 조사할 기회 | 경보 증가와 분석 우선순위 관리 |
| 자동 차단 | 의심 트래픽에 빠른 대응 | 오탐 검증과 차단 해제 절차 |
| 깊은 프로토콜 검사 | 통신 문맥을 고려한 분석 | 검사 범위와 성능 관리 |
| 여러 위치의 센서 | 관찰 공백 감소 | 구성 관리와 기록의 상호 연계 |

이 표는 앞서 살펴본 구조를 운영 관점에서 종합한 것이다. 모든 규칙을 가장 강하게 적용하는 것보다, 보호할 자산과 업무 특성에 맞게 탐지 및 대응 범위를 정하는 것이 중요하다.

## 7. 오탐과 미탐을 이해하는 방법

탐지 결과를 평가할 때는 경보 수와 실제 사건 수를 구분해야 한다. 먼저 탐지 목표를 정의한다. “공격 시도를 찾는 규칙”과 “실제 침해 성공을 찾는 규칙”은 같은 기준으로 평가할 수 없다.

아래는 공격 시도를 탐지 목표로 정했을 때의 기본 분류다.

| 실제 활동의 정답 | 탐지 있음: 양성 | 탐지 없음: 음성 |
| --- | --- | --- |
| 공격 | 정탐 TP | 미탐 FN |
| 정상 | 오탐 FP | 정상 음성 TN |

오탐이 많으면 분석 시간이 늘어나고, IPS에서는 정상 통신이 차단될 수 있다. 미탐은 탐지하지 못한 공격을 뜻한다. 경보가 줄었다고 성능이 좋아졌다고 판단하려면, 실제 공격을 놓치지 않는지도 확인해야 한다.

### 7-1. 탐지율과 정밀도의 차이

다음 수치는 설명을 위한 가정이며 제품 측정 결과가 아니다. 여기서는 **HTTP 요청 1건을 평가 단위 1개**로 정한다. 각 요청의 공격 여부는 미리 확인한 정답 라벨로 구분하고, 같은 요청에서 발생한 여러 경보는 하나의 탐지 결과로 합친다. 따라서 TP·FP·FN·TN은 원시 경보 개수가 아니라 요청별 판정 개수다. 평가 단위를 명시해야 한다는 문제는 IDS 시험 방법론을 다룬 NISTIR 7007에서도 설명한다. [29](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=50745)

- 전체 HTTP 요청은 10,000건이다.

- 실제 공격 요청은 100건이고, 그중 90건에서 탐지가 발생했다. TP는 90, FN은 10이다.

- 정상 요청 9,900건 중 99건에서 잘못된 탐지가 발생했다. FP는 99, TN은 9,801이다.

이때 결과는 다음과 같다.

| 지표 | 계산 | 결과 |
| --- | --- | --- |
| 탐지율 또는 재현율 | TP / (TP + FN) = 90 / 100 | 90% |
| 정밀도 | TP / (TP + FP) = 90 / 189 | 약 47.6% |
| 오탐률 FPR | FP / (FP + TN) = 99 / 9,900 | 1% |
| 탐지된 요청 중 오탐의 비율 | FP / (TP + FP) = 99 / 189 | 약 52.4% |
| 전체 정확도 | (TP + TN) / 전체 = 9,891 / 10,000 | 98.91% |

공격 요청의 90%를 탐지하고 전체 정확도도 높지만, 탐지가 발생한 요청 189건 중 실제 공격 요청은 90건이다. **정상 요청 중 오탐이 발생한 비율 1%와, 탐지된 요청 중 오탐의 비율 약 52.4%는 분모가 다르다.** 같은 요청에서 여러 경보가 발생할 수 있으므로 189건을 원시 경보 로그 189개와 동일시해서도 안 된다.

이 데이터에서 모든 요청을 음성으로 판정하는 시스템은 정확도가 99%이지만 공격 탐지율은 0%다. 따라서 전체 정확도 하나만으로 IDS의 유용성을 평가할 수 없다. 탐지 목표, 공격 비중, 평가 단위와 함께 재현율·정밀도·오탐률을 해석해야 한다.

운영 환경에서는 실제 공격의 전체 수를 알기 어려우므로 재현율을 경보 목록만으로 계산할 수 없다. 정답이 확인된 테스트 데이터와 사건 조사 결과가 필요하며, 경보가 없고 정답도 모르는 요청을 자동으로 TN에 포함해서는 안 된다. 또한 공격이 실패했다는 이유만으로 경보를 오탐으로 분류해서는 안 된다. 규칙의 목표가 공격 시도 탐지였다면, 실패한 시도를 정확히 찾은 경보일 수 있다.

## 8. 반드시 알아야 할 가시성과 운영상의 한계

### 8-1. 암호화된 통신

복호화되지 않은 HTTPS 트래픽에서는 HTTP URI나 요청 본문을 평문처럼 검사할 수 없다. Suricata도 TLS와 SSH의 암호화된 내용을 자체적으로 복호화하지 않는다고 명시한다. [8](https://docs.suricata.io/en/suricata-8.0.8/configuration/suricata-yaml.html)

연결 주소, 전송량, 시간 정보와 관찰 가능한 프로토콜 메타데이터는 분석에 활용할 수 있다. 다만 어떤 메타데이터가 보이는지도 프로토콜과 설정에 따라 달라진다. 예를 들어 TLS 1.3에서는 서버 인증서를 포함한 상당 부분의 핸드셰이크가 암호화된다. ECH가 사용되면 실제 서버 이름 등을 담은 ClientHello 정보도 보호된다. 따라서 SNI나 인증서가 수동 네트워크 센서에 항상 보인다고 가정해서는 안 된다. [26](https://www.rfc-editor.org/rfc/rfc9849.html)

HTTP 내용을 검사해야 한다면 센서가 실제로 평문을 볼 수 있는 TLS 종료 이후의 구간, 해당 요청을 처리하는 계층의 보안 기능, 호스트의 기록 등을 검토해야 한다. TLS가 한 번 종료됐더라도 백엔드 연결이 다시 암호화되면 그 구간의 수동 센서가 HTTP 내용을 읽을 수 있는 것은 아니다. 예를 들어 AWS WAF는 연동된 보호 리소스로 들어오는 HTTP와 HTTPS 요청을 검사하는 방식으로 작동한다. [17](https://docs.aws.amazon.com/waf/latest/developerguide/how-aws-waf-works.html)

### 8-2. 수집 손실과 검사 범위

경보가 없는 이유는 정상 활동만 있었기 때문일 수도 있지만, 공격이 탐지 조건에 일치하지 않았거나 분석할 데이터를 받지 못했기 때문일 수도 있다. 규칙 처리의 우선순위, 경보 억제 설정, 경보 큐의 한계 역시 기록에 영향을 줄 수 있다. 따라서 경보 로그만으로 검사와 통과·차단의 전체 상태를 판단해서는 안 된다. [28](https://docs.suricata.io/en/suricata-8.0.8/rules/rules-internals.html)

Suricata의 통계 문서는 커널의 수집 손실뿐 아니라 네트워크 카드 자체의 손실도 확인해야 한다고 설명한다. 따라서 수집 패킷 수, 수집 누락, 재조립 공백, 자원 사용량 등을 함께 봐야 한다. [10](https://docs.suricata.io/en/suricata-8.0.8/performance/statistics.html)

손실은 센서에 도착하기 전에도 발생한다. 예를 들어 여러 포트의 트래픽을 하나의 SPAN 목적지 포트로 모아 그 용량을 초과하면, 서비스 통신은 정상 전달되면서 IDS에 보낼 복사본만 누락될 수 있다. 따라서 센서의 수집 손실 카운터가 0이어도 전체 관찰 경로에 손실이 없다고 단정할 수 없다. 미러링 설정, 감시 대상의 합산 트래픽과 전달 경로도 확인해야 한다. [24](https://www.cisco.com/c/en/us/td/docs/switches/lan/c9000/mgmt/management-configuration-guide/span.html)

여기서 **수집 과정의 packet drop과 IPS 정책에 의한 drop은 의미가 다르다.** 전자는 분석할 패킷을 놓쳤다는 의미이고, 후자는 의도한 차단 동작일 수 있다. 같은 단어가 보이더라도 어떤 카운터와 로그인지 확인해야 한다. [5](https://docs.suricata.io/en/suricata-8.0.8/rules/intro.html) [10](https://docs.suricata.io/en/suricata-8.0.8/performance/statistics.html)

### 8-3. 정상 업무 변화와 탐지 회피

새 서비스의 도입, 백업 시간 변경, 허용된 취약점 점검 등은 평소와 다른 트래픽을 만들 수 있다. 경보가 발생하면 공격 여부와 함께 변경 작업이나 승인된 점검인지 확인해야 한다. 반대로 업무상 정상으로 보이는 통신이라고 해서 안전이 보장되는 것도 아니다. [16](https://secure.cisco.com/secure-firewall/docs/threat-protection-best-practices)

검사 엔진과 실제 서버의 해석이 다르면 우회 여지가 생길 수 있다. Suricata가 대상 운영체제에 따른 재조립 정책을 제공하는 이유도 서로 다른 처리 방식의 영향을 줄이기 위해서다. [8](https://docs.suricata.io/en/suricata-8.0.8/configuration/suricata-yaml.html)

### 8-4. 장애 시 통과와 차단

검사를 수행할 수 없을 때 어떻게 처리할지도 정해야 한다.

| 정책 | 검사 불능 상태의 처리 방향 | 주된 부담 |
| --- | --- | --- |
| Fail-open | 검사를 우회해 통신 허용 | 해당 구간의 검사 공백 |
| Fail-closed | 통신 차단 | 정상 서비스 중단 |

이 정책은 엔진 프로세스 오류와 전원 장애에서 같은 방식으로 구현되는 것이 아니다. Cisco는 Snort 프로세스가 바쁘거나 중단됐을 때의 Fail Open과 하드웨어 장애에 대응하는 Hardware Bypass를 구분한다. [3](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/device-config/740/management-center-device-config-74/interfaces-settings-ifcs-ips.html)

Suricata의 NFQUEUE 구성에서도 큐를 처리하는 프로그램이 없을 때 통과시키는 bypass 옵션을 사용할 수 있다. 이는 통신을 유지하는 대신 해당 검사 경로의 차단을 제공하지 않는 선택이다. [9](https://docs.suricata.io/en/suricata-8.0.8/ips/setting-up-ipsinline-for-linux.html)

검사 엔진이 실행 중이어도 메모리 한도 도달이나 애플리케이션 프로토콜 파서 오류 때문에 일부 흐름의 검사가 제한될 수 있다. 이때 트래픽을 폐기할지, 탐지를 생략하고 통과시킬지, 추가 분석을 우회할지는 엔진의 예외 정책에 따라 달라진다. 따라서 프로세스의 생존 여부뿐 아니라 예외 정책 설정과 실제 발동 통계도 점검해야 한다. [23](https://docs.suricata.io/en/suricata-8.0.8/configuration/exception-policies.html)

## 9. 실제 환경에서의 활용 방법

다음은 앞서 설명한 원리를 적용한 설계 예시다. 특정 조직의 운영 사례나 탐지 성공률을 제시한 것은 아니다.

### 9-1. 공개 웹 서비스 보호

인터넷에 공개된 웹 서비스를 운영한다면 외부 요청을 받는 구간과 서버 내부를 함께 살펴볼 수 있다.

- 네트워크 IDS/IPS는 지원하는 프로토콜과 검사 가능한 데이터 범위에서 의심 통신을 탐지한다.

- WAF는 HTTP 요청의 URI, 헤더, 본문 등 웹 요청 조건을 검사한다.

- 호스트 센서는 파일 변경이나 시스템 활동을 관찰한다.

- 담당자는 요청, 응답, 애플리케이션 로그와 호스트 기록을 연결해 실제 영향을 확인한다.

이때 HTTPS 복호화 위치와 센서 위치를 먼저 정해야 한다. 검사할 내용이 보이지 않는 위치에 규칙만 추가해서는 목적을 달성할 수 없다.

### 9-2. 내부 이동과 비정상 통신 조사

한 단말에서 여러 서버로 새롭게 접속하는 상황이라면, 내부 통신 경로의 가시성이 필요하다. 인터넷 경계의 센서만으로 충분한지, 서버 구간이나 중요 자산 앞에도 관찰 지점이 필요한지를 검토한다.

처음 보는 연결을 모두 차단하기보다 단말 역할, 대상 서버의 중요도, 사용 계정, 변경 작업 여부를 조사한다. 어떤 통신을 금지할지는 네트워크 정책과 탐지 근거를 함께 고려해 정한다.

### 9-3. 중요 파일과 호스트 활동 감시

관리 설정이나 서비스 파일이 변경됐다면 정상 배포인지 침해의 결과인지 구분할 자료가 필요하다. 파일 변경 기록에 작업자와 배포 이력, 프로세스 정보가 더해지면 조사에 도움이 된다.

Wazuh의 파일 무결성 모니터링과 Active Response는 변경 탐지와 후속 대응의 예로 볼 수 있다. 다만 제품을 설치했다는 사실만으로 모든 파일이나 모든 동작이 감시되는 것은 아니므로 실제 감시 경로와 조건을 확인해야 한다. [14](https://documentation.wazuh.com/current/user-manual/capabilities/file-integrity/how-it-works.html) [15](https://documentation.wazuh.com/current/user-manual/capabilities/active-response/)

### 9-4. 가용성이 중요한 환경

장비나 서비스가 통신 중단에 민감한 환경에서는 패시브 관찰을 통해 정상 활동을 먼저 파악하는 접근을 고려할 수 있다. 차단을 도입할 때는 검증된 범위부터 적용하고, 오탐이 발생했을 때 되돌릴 절차를 마련한다.

이는 모든 환경에서 반드시 같은 배치를 사용하라는 뜻이 아니다. 차단하지 않았을 때의 피해와 잘못 차단했을 때의 피해를 함께 평가하는 운영 판단이다.

## 10. 방화벽과 WAF 및 EDR과의 관계

여러 보안 기술은 기능이 일부 겹치지만 관찰 대상과 판단의 중심이 다르다. 아래는 역할을 이해하기 위한 개념 비교이며 제품마다 세부 기능은 다를 수 있다.

| 기술 | 중심이 되는 역할 | IDS/IPS와 연결되는 지점 |
| --- | --- | --- |
| 방화벽 | 정의된 접근 정책에 따라 통신 허용과 차단 | 불필요한 접근을 제한하고 허용된 통신에 검사 적용 |
| IDS/IPS | 의심 활동 분석과 탐지 결과에 따른 대응 | 네트워크 또는 호스트의 공격 징후 파악 |
| WAF | 웹 요청의 조건과 패턴 검사 | 웹 애플리케이션 보호에 특화된 검사 제공 |
| EDR | 엔드포인트의 행위 수집과 탐지, 조사와 대응 | 프로세스와 파일 등 호스트 문맥 보완 |
| SIEM | 여러 보안 데이터의 수집과 분석 및 사건 관리 | IDS/IPS 경보와 다른 기록을 연결 |

WAF의 웹 요청 검사, EDR의 호스트 행위 수집, SIEM의 데이터 연결과 조사 지원은 각 공식 문서에서도 확인할 수 있다. [17](https://docs.aws.amazon.com/waf/latest/developerguide/how-aws-waf-works.html) [18](https://learn.microsoft.com/en-us/defender-endpoint/overview-endpoint-detection-response) [19](https://learn.microsoft.com/en-us/azure/sentinel/overview)

예를 들어 네트워크에서 의심 연결을 발견하고 EDR에서 관련 프로세스 정보를 확인한 뒤, SIEM에서 동일 계정의 다른 활동을 함께 조사하는 흐름을 구성할 수 있다. 이는 여러 관찰 지점을 연결한 설계 예시다.

또한 현대 방화벽 제품에 IPS 기능이 통합되기도 한다. 따라서 “방화벽은 포트만 보고 IPS만 내용을 본다”처럼 제품 전체를 단순하게 구분하기보다, **어떤 보안 기능이 어느 데이터에 어떤 정책을 적용하는지** 확인하는 편이 정확하다. [2](https://docs.manage.security.cisco.com/cdfmc/c_network_analysis_and_intrusion_policy_basics_snort3.html)

## 11. 운영 절차와 점검 기준

IDS/IPS의 운영은 설치 후 규칙을 켜는 것으로 끝나지 않는다. 다음 절차는 앞서 설명한 원리와 공식 운영 지침을 바탕으로 정리한 적용 순서다.

### 11-1. 보호 대상과 관찰 지점 정의

먼저 보호할 서버와 서비스, 허용된 통신, 내부 주소 범위를 정한다. 이후 해당 통신의 양방향 흐름을 실제로 수집하는지 확인한다. 특히 주소 변수와 센서 위치가 의도한 보호 범위와 일치해야 한다.

요청과 응답이 서로 다른 경로를 지나는 비대칭 라우팅이나 수집 트래픽의 분산 설정도 확인해야 한다. 한쪽 방향만 보이거나 같은 연결의 패킷을 일관된 상태로 분석하지 못하면 연결 상태 추적과 요청·응답 분석이 불완전해질 수 있다. 예를 들어 Suricata의 workers 모드에서는 한 흐름의 양방향 패킷을 같은 스레드에 올바른 순서로 전달하는 조건이 중요하다. [25](https://docs.suricata.io/en/suricata-8.0.8/performance/packet-capture.html)

### 11-2. 탐지 상태에서 정상 활동 확인

새 규칙이 어떤 정상 업무에 반응하는지 확인한다. 경보 수가 많다면 공격이 많은 것인지, 규칙 조건이나 주소 설정이 맞지 않는 것인지 구분한다.

Cisco의 운영 지침도 이벤트의 근거를 확인하고, 가능한 한 좁은 범위에서 정책을 조정하도록 권고한다. 포트 스캔 방지 기능에 대해서는 탐지 상태에서 검토한 뒤 오탐을 해결하고 차단을 적용하는 절차를 제시한다. [16](https://secure.cisco.com/secure-firewall/docs/threat-protection-best-practices)

### 11-3. 검증한 규칙부터 차단 적용

대상 서비스와 관련성이 높고 탐지 근거를 검토한 규칙부터 적용한다. 적용 전에는 정상 요청이 유지되는지, 차단 대상이 실제로 차단되는지, 예외 설정이 너무 넓지 않은지 확인한다.

예외를 추가할 때는 적용 대상, 이유, 담당자와 재검토 시점을 기록하는 것이 좋다. 임시 예외가 계속 남으면 감시 공백으로 굳어질 수 있다.

### 11-4. 동작을 여러 증거로 확인

검증은 “경보가 보였다”에서 멈추지 않는다. 목적에 따라 다음 증거를 연결한다.

| 확인할 질문 | 확인할 자료 |
| --- | --- |
| 검사할 트래픽을 받았는가 | 미러링 구성, 수집 통계와 패킷 자료 |
| 의도한 규칙이 일치했는가 | 규칙 식별자와 경보 내용, 시험 요청과의 연관 관계 |
| 엔진이 폐기를 판정했는가 | 해당 패킷에 연결되는 최종 판정과 차단 기록 |
| 요청 처리를 실제로 막았는가 | 판정 기록, 클라이언트 결과, 차단 지점 이후의 관측 자료와 서버 처리 기록의 대조 |
| 공격 성공을 막았는가 | 미리 정의한 공격 성공 조건과 대상 시스템 상태의 확인 |
| 정상 업무가 유지되는가 | 정상 요청 테스트와 서비스 오류율 |
| 과부하로 관찰이 누락됐는가 | 미러링 경로와 센서의 수집 손실, 재조립 공백, 자원 및 예외 통계 |
| 탐지 이후 대응이 이루어졌는가 | 사건 처리 기록과 대응 시간 |

이 표는 시험 설계와 운영 점검을 위한 정리다. 수집 손실은 미러링 경로, 엔진 내부 통계와 NIC 통계를 함께 확인하고, 규칙 변경 후에는 알려진 정상 및 탐지 대상 사례를 다시 확인해야 한다. [10](https://docs.suricata.io/en/suricata-8.0.8/performance/statistics.html) [24](https://www.cisco.com/c/en/us/td/docs/switches/lan/c9000/mgmt/management-configuration-guide/span.html)

Suricata EVE JSON에서는 개별 경보의 `alert.action`과 패킷의 최종 `verdict`를 구분한다. 하나의 패킷이 여러 규칙에 일치하면 `alert.action`이 `allowed`인 경보에도 최종 `verdict.action`은 `drop`으로 기록될 수 있다. `verdict`가 기록되도록 설정한 경우에는 해당 필드를 함께 확인해야 한다. 개별 경보의 조치만으로 최종 통과·차단 여부를 단정해서는 안 된다. [22](https://docs.suricata.io/en/suricata-8.0.8/output/eve/eve-json-format.html)

최종 폐기 판정 역시 애플리케이션에서 이미 발생한 모든 효과를 되돌렸다는 뜻은 아니다. 시험에서는 시간, 흐름과 요청 식별 정보를 맞춰 엔진의 판정과 차단 지점 이후의 관측 자료, 서버의 처리 결과를 연결한다. 서버 접근 로그에 항목이 없다는 사실만으로 미도달을 입증할 수는 없으므로, 정상 대조 요청이 기록되는지 등 로그 수집의 동작도 함께 확인한다.

### 11-5. 규칙과 엔진을 지속적으로 관리

보호 서비스가 바뀌면 규칙의 필요성도 달라진다. 업데이트 전후의 경보와 서비스 영향을 비교하고, 문제가 생겼을 때 이전 설정으로 돌아갈 수 있도록 변경 이력을 남긴다. 탐지 정책을 운영 환경과 계속 맞추는 과정이 필요하다.

## 12. Suricata 규칙으로 이해하는 탐지와 차단

아래는 동작을 설명하기 위한 학습용 예시다. 실제 공격을 재현한 기록이 아니라, 무해한 HTTP 요청을 의도적으로 탐지 대상으로 정해 IDS와 IPS의 차이를 살펴보는 구성이다.

### 12-1. 탐지할 조건

다음과 같이 가정한다.

- 보호할 HTTP 서버가 HOME_NET 주소 범위에 포함된다.

- 클라이언트 주소는 EXTERNAL_NET으로 설정한 범위에 포함된다.

- 센서가 해당 TCP 연결의 수립 과정부터 양방향 트래픽을 관찰할 수 있다.

- 검사 대상은 평문 HTTP/1.1이며 요청은 `GET /ids-ips-demo`이다.

EXTERNAL_NET이라는 이름이 실제 인터넷만 자동으로 뜻하는 것은 아니다. 주소 변수는 설정값이며, 예를 들어 EXTERNAL_NET을 HOME_NET의 바깥으로 지정했다면 내부 클라이언트에서 내부 서버로 보내는 요청은 아래 규칙의 출발지 조건에 일치하지 않는다. [8](https://docs.suricata.io/en/suricata-8.0.8/configuration/suricata-yaml.html)

### 12-2. 경보 규칙

다음은 한 줄짜리 Suricata 규칙이다.

```text
alert http $EXTERNAL_NET any -> $HOME_NET any (msg:"LAB HTTP IDS IPS demo"; flow:established,to_server; http.method; content:"GET"; bsize:3; http.uri; content:"/ids-ips-demo"; bsize:13; sid:1000001; rev:1;)
```

이 규칙은 지정한 주소 범위에서 서버로 향하는 연결 중, HTTP 메서드가 GET이고 정규화된 URI가 /ids-ips-demo인 요청에 경보를 발생시키기 위한 것이다. [6](https://docs.suricata.io/en/suricata-8.0.8/rules/http-keywords.html) [7](https://docs.suricata.io/en/suricata-8.0.8/rules/payload-keywords.html)

| 구성 요소 | 의미 |
| --- | --- |
| alert | 경보 생성 |
| http | HTTP로 분석한 트래픽 대상 |
| $EXTERNAL_NET any -> $HOME_NET any | 지정한 출발지 범위에서 보호 대상 범위로 향하는 통신 |
| `flow:established,to_server` | 연결이 수립된 흐름 중 서버 방향 |
| http.method와 content:"GET", bsize:3 | 메서드 버퍼가 GET과 일치 |
| http.uri와 content:"/ids-ips-demo", bsize:13 | 정규화된 URI 버퍼가 해당 13바이트 문자열과 일치 |
| sid:1000001 | 규칙 식별자 |
| rev:1 | 규칙 수정 번호 |

content만 사용하면 문자열 포함 조건이 된다. 여기서는 bsize로 버퍼 길이까지 제한했으므로 /ids-ips-demo-extra나 /ids-ips-demo?x=1을 같은 URI로 취급하지 않는다. 또한 http.uri는 정규화된 값을 검사하므로, 전송된 원문 자체와 구분해야 한다. [6](https://docs.suricata.io/en/suricata-8.0.8/rules/http-keywords.html) [7](https://docs.suricata.io/en/suricata-8.0.8/rules/payload-keywords.html)

이 주소는 동작 확인을 위한 표시이며 공격을 의미하지 않는다. 시험의 탐지 목표를 해당 요청으로 정했으므로 경보가 발생해도 그 자체를 보안상 오탐이라고 평가하지 않는다. 이 규칙은 수집·규칙 일치·조치의 차이를 확인하는 용도이며, 실제 공격 탐지율이나 침해 방지 성능을 입증하는 용도가 아니다.

### 12-3. 같은 조건을 차단에 사용하기

기존 규칙의 action을 alert에서 drop으로 바꾸면 차단 조치를 지정할 수 있다. 그러나 실제 차단에는 **IPS 모드와 인라인 통신 경로가 함께 필요하다.** 미러링한 복사본만 보는 구성에서 첫 단어를 바꿔도 원래 요청이 차단되지는 않는다. [4](https://docs.suricata.io/en/suricata-8.0.8/ips/ips-concept.html) [9](https://docs.suricata.io/en/suricata-8.0.8/ips/setting-up-ipsinline-for-linux.html)

Suricata의 대표 조치는 다음과 같다. [5](https://docs.suricata.io/en/suricata-8.0.8/rules/intro.html)

| 조치 | 의미 |
| --- | --- |
| alert | 경보 생성 |
| drop | IPS 경로에서 패킷 폐기와 경보 생성 |
| reject | TCP RST 또는 ICMP 오류로 거절 통지하며 IPS 모드에서는 폐기도 적용 |

`drop`은 웹 서버처럼 HTTP 403 응답을 만들어 주는 기능이 아니다. 요청 실패나 타임아웃 등으로 보일 수 있다. 따라서 클라이언트 화면만 보지 말고, 11절에서 구분한 최종 판정과 서버 측 처리 증거를 함께 확인한다.

### 12-4. 예시를 적용할 때 확인할 사항

규칙 파일은 설정의 rule-files 등에 등록해 실제로 로드해야 한다. 파일명을 local.rules로 정했다고 자동 적용되는 것은 아니다. [8](https://docs.suricata.io/en/suricata-8.0.8/configuration/suricata-yaml.html)

또한 위 규칙의 URI 검사는 암호화된 HTTPS의 내부 경로에 그대로 적용되지 않는다. 센서가 평문 HTTP를 볼 수 있어야 한다. 비교할 때에는 `alert` 규칙과 `drop` 규칙을 같은 SID로 동시에 추가하는 대신 기존 규칙을 교체하고, 다른 차단 규칙이나 허용 예외의 영향도 확인한다. 최종 결과는 규칙의 우선순위와 처리 단계에도 영향을 받는다. [28](https://docs.suricata.io/en/suricata-8.0.8/rules/rules-internals.html)

아래는 주소 범위, 연결 상태, 프로토콜 분석 등 나머지 조건이 충족됐을 때의 규칙 의미상 예상이다. 실제 실행 결과가 아니다. 비교 시험은 각각 새 TCP 연결로 수행해 앞선 차단이나 연결 상태가 다음 요청에 영향을 주지 않도록 한다.

| 요청 | 이 규칙의 예상 일치 여부 | 확인하는 조건 |
| --- | --- | --- |
| `GET /ids-ips-demo` | 일치 | 기준 요청 |
| `GET /` | 불일치 | 다른 URI |
| `POST /ids-ips-demo` | 불일치 | 다른 메서드 |
| `GET /ids-ips-demo-extra` | 불일치 | URI 길이 |
| `GET /ids-ips-demo?x=1` | 불일치 | 쿼리를 포함한 URI 길이 |

규칙에 불일치한다는 사실과 시스템 전체가 통과시킨다는 사실은 다르다. 불일치 요청은 다른 차단 정책이나 통신 장애가 없다면 IDS와 IPS 구성 모두에서 통과해야 한다.

검증 수준도 구분해야 한다. Suricata의 `-T`는 설정 검사이고, `-r`은 저장된 PCAP을 읽는 오프라인 분석이다. 두 동작 모두 실제 통신 경로의 인라인 차단을 단독으로 입증하지는 않는다. [27](https://docs.suricata.io/en/suricata-8.0.8/command-line-options.html)

| 검증 단계 | 확인할 수 있는 범위 |
| --- | --- |
| 공식 문서와 규칙 검토 | 키워드의 의미와 의도한 조건의 타당성 |
| 설정 검사 `-T` | 지정한 환경에서 설정과 규칙을 읽는 과정의 오류 |
| PCAP 분석 `-r` | 제공한 캡처에 대한 규칙 일치와 경보 발생 |
| 실제 인라인 시험 | 실제 전달 경로에서의 판정과 클라이언트·서버 결과 |

실제 검증 기록에는 엔진 버전, 설정과 규칙 버전, 수집 방식과 센서 위치, 시험 요청, 경보와 최종 판정, 클라이언트와 서버의 관측 결과를 함께 남긴다. 이 글에서는 공식 문서와 대조하여 규칙의 의미를 검토했으며, 실제 Suricata 환경의 설정 검사·PCAP 분석·인라인 차단 시험은 수행하지 않았다. 따라서 이 절은 예상 동작과 확인 절차를 설명하는 학습용 예시다.

## 13. 학습에 활용할 수 있는 도구

| 도구 | 주요 역할 | 학습할 때의 관점 |
| --- | --- | --- |
| Snort | 규칙 기반 네트워크 분석과 탐지 및 인라인 차단 | 패시브와 인라인 모드, 규칙의 조건과 조치 |
| Suricata | 네트워크 IDS, IPS와 보안 모니터링 엔진 | 프로토콜 분석, 규칙 작성, 경보와 통계 |
| Zeek | 수동형 네트워크 분석과 상세 로그 및 스크립트 기반 분석 | 의심 통신의 맥락과 연결 관계 조사 |
| Wazuh | 호스트 기록과 파일 변경 분석 및 후속 대응 기능 | 호스트 관찰과 Active Response의 구분 |

각 도구의 역할은 공식 문서를 기준으로 정리했다. Snort와 Suricata는 운영 모드에 따라 IDS와 IPS로 사용할 수 있다. Zeek는 네트워크 활동을 구조화된 기록으로 남기는 접근이 중심이며, Wazuh의 파일 무결성 모니터링과 Active Response는 호스트 탐지 및 대응을 이해하는 사례가 된다. [12](https://docs.snort.org/start/inspection) [20](https://docs.suricata.io/en/suricata-8.0.8/what-is-suricata.html) [13](https://docs.zeek.org/en/current/about/what.html) [14](https://documentation.wazuh.com/current/user-manual/capabilities/file-integrity/how-it-works.html) [15](https://documentation.wazuh.com/current/user-manual/capabilities/active-response/)

처음 학습한다면 한 가지 무해한 요청을 정해 규칙 일치와 경보를 확인하고, 그다음 실제 통신 경로와 차단 정책을 바꾸어 결과를 비교하는 순서가 개념을 연결하기 좋다. 설치 여부보다 **어떤 데이터를 관찰했고 어떤 조건으로 판단했으며 어떤 결과가 발생했는지** 설명할 수 있는지가 중요하다.

## 14. 학습을 통해 정리한 핵심

IDS와 IPS의 공통 출발점은 관찰한 활동에서 보안상 의미 있는 징후를 찾는 것이다. IDS는 그 결과를 기록과 경보로 제공하고, IPS는 적용된 정책에 따라 통신이나 동작을 통제할 수 있다.

이 구분만큼 중요한 것이 관찰 범위다. 센서가 필요한 데이터를 볼 수 있는지, 암호화나 수집 손실로 분석할 수 없는 부분은 없는지, 엔진의 해석이 실제 시스템과 맞는지를 확인해야 한다. 탐지 규칙이 정확해도 데이터가 보이지 않으면 의도한 보호를 제공하기 어렵다.

운영에서는 탐지와 조치의 품질을 함께 평가해야 한다. 경보의 근거를 조사하고, 오탐과 미탐을 구분하며, 차단 정책이 정상 업무에 주는 영향을 확인한다. 네트워크 기록과 호스트 활동, 다른 보안 시스템의 정보를 연결하면 사건을 이해할 근거를 더 확보할 수 있다.

**IDS/IPS의 효과를 판단하는 기준은 설치 여부가 아니라, 필요한 활동을 관찰하고 적절하게 탐지하며 그 결과를 실제 대응으로 연결할 수 있는가이다.**

## 참고 자료

기본 개념과 분류는 NIST SP 800-94를 참고하고, 구현과 운영 예시는 각 프로젝트 및 제품의 공식 문서를 사용했다. NIST SP 800-94는 2007년 최종본이며, 2012년 Revision 1 초안은 최종 문서로 발행되지 않고 폐기됐다. 따라서 최신 개정본으로 소개하지 않는다. [21](https://csrc.nist.gov/pubs/sp/800/94/final) 평가 단위에 관한 NISTIR 7007은 2003년의 시험 방법론 자료이며 최신 제품의 성능을 뒷받침하는 근거로 사용하지 않았다. Suricata 구현 예시는 8.0.8 문서를 기준으로 작성했다.

자료 확인일은 2026년 11월 30일이다.

1. [NIST SP 800-94](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-94.pdf)

2. [Cisco Intrusion prevention](https://docs.manage.security.cisco.com/cdfmc/c_network_analysis_and_intrusion_policy_basics_snort3.html)

3. [Cisco Inline Sets and Passive Interfaces](https://www.cisco.com/c/en/us/td/docs/security/secure-firewall/management-center/device-config/740/management-center-device-config-74/interfaces-settings-ifcs-ips.html)

4. [Suricata IPS Concept](https://docs.suricata.io/en/suricata-8.0.8/ips/ips-concept.html)

5. [Suricata Rules Format](https://docs.suricata.io/en/suricata-8.0.8/rules/intro.html)

6. [Suricata HTTP Keywords](https://docs.suricata.io/en/suricata-8.0.8/rules/http-keywords.html)

7. [Suricata Payload Keywords](https://docs.suricata.io/en/suricata-8.0.8/rules/payload-keywords.html)

8. [Suricata.yaml](https://docs.suricata.io/en/suricata-8.0.8/configuration/suricata-yaml.html)

9. [Suricata Setting up IPS/inline for Linux](https://docs.suricata.io/en/suricata-8.0.8/ips/setting-up-ipsinline-for-linux.html)

10. [Suricata Statistics](https://docs.suricata.io/en/suricata-8.0.8/performance/statistics.html)

11. [Snort 3 flowbits](https://docs.snort.org/rules/options/non_payload/flowbits)

12. [Snort 3 Reading Traffic](https://docs.snort.org/start/inspection)

13. [Zeek What Is Zeek](https://docs.zeek.org/en/current/about/what.html)

14. [Wazuh File integrity monitoring](https://documentation.wazuh.com/current/user-manual/capabilities/file-integrity/how-it-works.html)

15. [Wazuh Active Response](https://documentation.wazuh.com/current/user-manual/capabilities/active-response/)

16. [Cisco Threat Protection Best Practices](https://secure.cisco.com/secure-firewall/docs/threat-protection-best-practices)

17. [AWS How AWS WAF works](https://docs.aws.amazon.com/waf/latest/developerguide/how-aws-waf-works.html)

18. [Microsoft Overview of endpoint detection and response](https://learn.microsoft.com/en-us/defender-endpoint/overview-endpoint-detection-response)

19. [Microsoft What is Microsoft Sentinel SIEM](https://learn.microsoft.com/en-us/azure/sentinel/overview)

20. [Suricata What is Suricata](https://docs.suricata.io/en/suricata-8.0.8/what-is-suricata.html)

21. [NIST SP 800-94 발행 정보](https://csrc.nist.gov/pubs/sp/800/94/final)

22. [Suricata EVE JSON Format](https://docs.suricata.io/en/suricata-8.0.8/output/eve/eve-json-format.html)

23. [Suricata Exception Policies](https://docs.suricata.io/en/suricata-8.0.8/configuration/exception-policies.html)

24. [Cisco Switch Port Analyzer](https://www.cisco.com/c/en/us/td/docs/switches/lan/c9000/mgmt/management-configuration-guide/span.html)

25. [Suricata Packet Capture](https://docs.suricata.io/en/suricata-8.0.8/performance/packet-capture.html)

26. [RFC 9849 — TLS Encrypted Client Hello](https://www.rfc-editor.org/rfc/rfc9849.html)

27. [Suricata Command Line Options](https://docs.suricata.io/en/suricata-8.0.8/command-line-options.html)

28. [Suricata Rule Processing](https://docs.suricata.io/en/suricata-8.0.8/rules/rules-internals.html)

29. [NISTIR 7007 — An Overview of Issues in Testing Intrusion Detection Systems](https://tsapps.nist.gov/publication/get_pdf.cfm?pub_id=50745)
