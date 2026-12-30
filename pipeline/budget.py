"""작업 전 공용 예산을 예약한다. 사용량이 불확실하면 예약액을 유지한다."""
import json
import os
import subprocess
from urllib.parse import unquote, urlsplit


def rpc(model, p_id=None, p_input=None, p_output=None):
    url = urlsplit(os.getenv("EXARCHIVO_BUDGET_DB", os.getenv("LYKEION_BUDGET_DB", "")))
    if url.scheme not in ("postgres", "postgresql") or not url.hostname or not url.username or not url.password:
        raise RuntimeError("전용 예산 DB 연결 설정이 없습니다. 유료 호출을 중지합니다.")
    # 비밀번호를 인자나 로그에 남기지 않는다. 모델명은 psql 변수 인용으로 전달한다.
    env = {"PATH": os.environ["PATH"], "PGHOST": url.hostname, "PGPORT": str(url.port or 5432),
           "PGDATABASE": unquote(url.path.lstrip("/")) or "postgres", "PGSSLMODE": "require",
           "PGUSER": unquote(url.username), "PGPASSWORD": unquote(url.password), "PGCONNECT_TIMEOUT": "10"}
    args = ["psql", "-XAtqw", "-v", "ON_ERROR_STOP=1", "-v", "model=" + model]
    sql = "select ai_meter.ai_budget(:'model');"
    if p_id:
        args.extend(["-v", "ticket=" + p_id, "-v", "inputs=" + str(int(p_input)), "-v", "outputs=" + str(int(p_output))])
        sql = "select ai_meter.ai_budget(:'model', :'ticket'::uuid, :'inputs'::bigint, :'outputs'::bigint);"
    try:
        result = subprocess.run(args, input=sql, text=True, capture_output=True, env=env, timeout=30)
        if result.returncode:
            for code in ("daily_budget_exceeded", "monthly_budget_exceeded", "unpriced_model", "budget_not_configured"):
                if code in result.stderr:
                    raise RuntimeError("AI 예산 확인 실패: " + code)
            raise RuntimeError("AI 예산 DB 연결 또는 실행 오류")
        return json.loads(result.stdout)
    except (OSError, subprocess.TimeoutExpired, ValueError):
        raise RuntimeError("AI 예산 응답 오류. psql과 전용 연결 설정을 확인하세요.") from None


class Reservation:
    def __init__(self, model):
        self.model = model
        self.ticket = None
        self.maximum = 64000
        if os.getenv("EXARCHIVO_BUDGET_REQUIRED", os.getenv("LYKEION_BUDGET_REQUIRED")) == "1" or os.getenv("EXARCHIVO_BUDGET_DB", os.getenv("LYKEION_BUDGET_DB")):
            data = rpc(model)
            if not data.get("id") or not 1 <= data["max_output"] <= 64000:
                raise RuntimeError("잘못된 예산 응답")
            self.ticket = data["id"]
            self.maximum = data["max_output"]

    def finish(self, inputs, outputs):
        if not self.ticket or not inputs or outputs is None:
            return
        result = rpc(self.model, p_id=self.ticket, p_input=inputs, p_output=outputs)
        print(f"AI 예산 사용액(설정 단가): USD {result['usd']}")
