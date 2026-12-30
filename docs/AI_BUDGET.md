# 번역·풀이·비교 공용 예산

Actions에서 유료 요청을 보내기 전에 `ai_meter` 전용 계정으로 일별·월별 잔액을 확인합니다.
누적 기준은 UTC 요청 예약일이며 단위는 USD입니다. 예산 또는 단가를 모르면 요청하지 않습니다.
실제 제공사 청구액과 다를 수 있으므로 제공사의 지출 제한도 함께 관리하세요.

## 운영 설정

1. Supabase에 최신 `supabase/schema.sql`을 적용합니다. `ai_meter`를 Data API에 노출하지 마세요.
2. SQL 관리자로 아래 역할을 한 번 만들고, 안전한 관리 도구로 강한 임의 비밀번호를 지정합니다.
   psql에서는 `\password exarchivo_budget`을 쓸 수 있습니다. 공용 역할이나 운영 DB 관리자 계정을 재사용하지 마세요.

```sql
create role exarchivo_budget login noinherit;
grant usage on schema ai_meter to exarchivo_budget;
grant execute on function ai_meter.ai_budget(text,uuid,bigint,bigint) to exarchivo_budget;
```

3. 관리자로 일·월 예산과 **사용하는 모델별** 단가를 설정합니다. 아래는 psql 변수 템플릿입니다.
   일·월 USD 금액, 입력·출력 100만 토큰당 USD 가격과 요청당 토큰 상한을 입력합니다.
   단가가 구간별로 다르면 적용 가능한 가장 높은 요율을 사용하세요.
   `input_max`는 제공사가 허용하는 최대 입력 토큰 이상이어야 합니다. 평균 입력 길이를 쓰면 초과 청구가 가능합니다.
   `output_max`는 실제 요청에도 적용하며 1~64000 범위입니다.

```sql
insert into ai_meter.ai_limits(daily_usd, monthly_usd)
values (:daily_usd, :monthly_usd)
on conflict (singleton) do update set daily_usd = excluded.daily_usd, monthly_usd = excluded.monthly_usd;

insert into ai_meter.ai_rates(model,input_usd,output_usd,input_ceiling,output_ceiling)
values (:'model', :input_price, :output_price, :input_max, :output_max)
on conflict (model) do update set input_usd = excluded.input_usd,
    output_usd = excluded.output_usd, input_ceiling = excluded.input_ceiling,
    output_ceiling = excluded.output_ceiling;
```

   모델 키는 `openai:<모델명>`, `claude:<모델명>`, `gemini:<모델명>`입니다.
   낱말 풀이는 별도 단계로 실행되므로 해당 단계의 Claude 기본 모델도 등록하세요.
4. GitHub Actions Secret `EXARCHIVO_BUDGET_DB`에 전용 역할의 PostgreSQL URL을 저장합니다.
   Supabase Session pooler를 쓰면 사용자명은 `exarchivo_budget.<프로젝트 참조>`입니다.
   특수 문자는 URL 인코딩하고 비밀번호를 로그와 커밋에 남기지 마세요. 연결은 SSL을 요구합니다.
5. 로컬 실행은 psql 설치 후 같은 환경 변수를 지정해야 공용 예산에 포함됩니다.
   `EXARCHIVO_BUDGET_REQUIRED=1`을 함께 사용하면 URL을 빠뜨렸을 때도 유료 실행을 차단합니다.
   Actions는 항상 이 모드를 사용합니다. `--plan`은 API와 예산을 사용하지 않습니다.

## 계산과 점검

설정 행을 잠그고 최대 입력과 출력 비용을 합산해 예약합니다. 다른 작업에서 잡아 둔 금액도 포함합니다.
응답의 토큰 수가 확인되면 예약 당시 단가로 정산합니다. 매 재시도는 새 예약입니다.
Claude의 자동 재시도와 대체 모델은 예산 적용 시 사용하지 않습니다. 청구 여부가 불확실한 통신 오류,
정산 실패, 사용량 누락과 Claude 모델 불일치 시에는 예약을 유지합니다.
한 요청의 최대 비용이 잔액보다 크면 실제 입력이 짧아도 중지됩니다.

```sql
select day, model, count(*) as requests,
       sum(amount) filter(where settled) as settled_usd,
       sum(amount) filter(where not settled) as reserved_usd
from ai_meter.ai_charges group by day, model order by day desc;
```

미정산 항목은 제공사 사용 내역과 대조하세요. 중단된 요청의 예약을 자동 해제하지 않습니다.
예산은 이 파이프라인에서 설정한 단가에 한정됩니다. 같은 키를 사용하는 외부 작업, 세금, 환율, 별도 요금은 포함하지 않습니다.
