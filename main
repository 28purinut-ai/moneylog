import csv
import io
import os
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from functools import wraps

from flask import Flask, abort, flash, make_response, redirect, render_template, request, session, url_for
from flask_sqlalchemy import SQLAlchemy
from flask_wtf.csrf import CSRFProtect
from sqlalchemy import func
from sqlalchemy.pool import NullPool


BASE_DIR = os.path.abspath(os.path.dirname(__file__))
os.makedirs(os.path.join(BASE_DIR, "instance"), exist_ok=True)

app = Flask(__name__, template_folder="templates", static_folder="static")
is_vercel = os.getenv("VERCEL") == "1"
database_url = os.getenv("DATABASE_URL", "").strip()

if is_vercel and not database_url:
    raise RuntimeError(
        "ยังไม่ได้ตั้งค่า DATABASE_URL สำหรับ Vercel กรุณาเชื่อมต่อ PostgreSQL "
        "และเพิ่ม Environment Variable ชื่อ DATABASE_URL ก่อน Deploy"
    )

if database_url.startswith("postgres://"):
    database_url = database_url.replace("postgres://", "postgresql://", 1)

app.config.update(
    SECRET_KEY=os.getenv("SECRET_KEY", "dev-secret-key-change-before-deploy"),
    SQLALCHEMY_DATABASE_URI=database_url or "sqlite:///accounting.db",
    SQLALCHEMY_TRACK_MODIFICATIONS=False,
    SQLALCHEMY_ENGINE_OPTIONS={
        "pool_pre_ping": True,
        **({"poolclass": NullPool} if is_vercel else {}),
    },
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=is_vercel,
    WTF_CSRF_TIME_LIMIT=3600,
)

db = SQLAlchemy(app)
csrf = CSRFProtect(app)


class Transaction(db.Model):
    __tablename__ = "transactions"

    id = db.Column(db.Integer, primary_key=True)
    title = db.Column(db.String(120), nullable=False)
    amount = db.Column(db.Numeric(12, 2), nullable=False)
    kind = db.Column(db.String(10), nullable=False)  # income / expense
    category = db.Column(db.String(40), nullable=False)
    transaction_date = db.Column(db.Date, nullable=False, default=date.today)
    note = db.Column(db.String(300), nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=datetime.utcnow)


# Create tables on first request for each warm serverless instance.
_tables_ready = False


@app.before_request
def ensure_tables():
    global _tables_ready
    if not _tables_ready:
        db.create_all()
        _tables_ready = True


def login_required(view):
    @wraps(view)
    def wrapped_view(*args, **kwargs):
        if not session.get("logged_in"):
            return redirect(url_for("login", next=request.path))
        return view(*args, **kwargs)
    return wrapped_view


@app.template_filter("money")
def money(value):
    try:
        return f"฿{Decimal(str(value or 0)):,.2f}"
    except (InvalidOperation, ValueError):
        return "฿0.00"


@app.route("/login", methods=["GET", "POST"])
def login():
    if session.get("logged_in"):
        return redirect(url_for("index"))

    if request.method == "POST":
        password = os.getenv("APP_PASSWORD", "1234")
        entered = request.form.get("password", "")
        if entered and entered == password:
            session.clear()
            session["logged_in"] = True
            flash("เข้าสู่ระบบสำเร็จ", "success")
            next_page = request.args.get("next", "")
            if not next_page.startswith("/") or next_page.startswith("//"):
                next_page = url_for("index")
            return redirect(next_page)
        flash("รหัสผ่านไม่ถูกต้อง ลองใหม่อีกครั้ง", "error")

    return render_template("login.html")


@app.post("/logout")
@login_required
def logout():
    session.clear()
    flash("ออกจากระบบแล้ว", "success")
    return redirect(url_for("login"))


@app.route("/")
@login_required
def index():
    month_value = request.args.get("month", date.today().strftime("%Y-%m"))
    try:
        selected_month = datetime.strptime(month_value, "%Y-%m").date()
        month_value = selected_month.strftime("%Y-%m")
    except ValueError:
        selected_month = date.today().replace(day=1)
        month_value = selected_month.strftime("%Y-%m")

    month_start = selected_month.replace(day=1)
    if month_start.month == 12:
        next_month = date(month_start.year + 1, 1, 1)
    else:
        next_month = date(month_start.year, month_start.month + 1, 1)

    month_query = Transaction.query.filter(
        Transaction.transaction_date >= month_start,
        Transaction.transaction_date < next_month,
    )
    income_total = db.session.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(
        Transaction.kind == "income",
        Transaction.transaction_date >= month_start,
        Transaction.transaction_date < next_month,
    ).scalar()
    expense_total = db.session.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(
        Transaction.kind == "expense",
        Transaction.transaction_date >= month_start,
        Transaction.transaction_date < next_month,
    ).scalar()
    all_income = db.session.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(
        Transaction.kind == "income"
    ).scalar()
    all_expense = db.session.query(func.coalesce(func.sum(Transaction.amount), 0)).filter(
        Transaction.kind == "expense"
    ).scalar()

    transactions = month_query.order_by(
        Transaction.transaction_date.desc(), Transaction.id.desc()
    ).all()
    month_net = Decimal(str(income_total)) - Decimal(str(expense_total))
    balance = Decimal(str(all_income)) - Decimal(str(all_expense))

    return render_template(
        "index.html",
        transactions=transactions,
        month=month_value,
        income_total=income_total,
        expense_total=expense_total,
        month_net=month_net,
        balance=balance,
        transaction_count=len(transactions),
        today=date.today().isoformat(),
    )


@app.post("/transactions")
@login_required
def add_transaction():
    title = request.form.get("title", "").strip()
    amount_text = request.form.get("amount", "").strip().replace(",", "")
    kind = request.form.get("kind", "")
    category = request.form.get("category", "").strip()
    date_text = request.form.get("transaction_date", "").strip()
    note = request.form.get("note", "").strip()

    if not title or len(title) > 120:
        flash("กรุณากรอกชื่อรายการ (ไม่เกิน 120 ตัวอักษร)", "error")
        return redirect(url_for("index"))
    if kind not in ("income", "expense"):
        flash("กรุณาเลือกประเภทรายการให้ถูกต้อง", "error")
        return redirect(url_for("index"))
    if not category or len(category) > 40:
        flash("กรุณาเลือกหมวดหมู่", "error")
        return redirect(url_for("index"))

    try:
        amount = Decimal(amount_text)
        transaction_date = date.fromisoformat(date_text)
        if not amount.is_finite() or amount <= 0 or amount > Decimal("9999999999.99"):
            raise InvalidOperation
    except (InvalidOperation, ValueError):
        flash("จำนวนเงินหรือวันที่ไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง", "error")
        return redirect(url_for("index"))

    transaction = Transaction(
        title=title,
        amount=amount,
        kind=kind,
        category=category,
        transaction_date=transaction_date,
        note=note[:300] or None,
    )
    db.session.add(transaction)
    db.session.commit()
    flash("บันทึกรายการเรียบร้อยแล้ว", "success")
    return redirect(url_for("index", month=transaction_date.strftime("%Y-%m")))


@app.post("/transactions/<int:transaction_id>/delete")
@login_required
def delete_transaction(transaction_id):
    transaction = db.session.get(Transaction, transaction_id)
    if transaction is None:
        abort(404)
    month_value = transaction.transaction_date.strftime("%Y-%m")
    db.session.delete(transaction)
    db.session.commit()
    flash("ลบรายการแล้ว", "success")
    return redirect(url_for("index", month=month_value))


def safe_csv_text(value):
    text_value = str(value or "")
    if text_value.startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + text_value
    return text_value


@app.get("/export.csv")
@login_required
def export_csv():
    month_value = request.args.get("month", date.today().strftime("%Y-%m"))
    try:
        selected_month = datetime.strptime(month_value, "%Y-%m").date()
    except ValueError:
        selected_month = date.today().replace(day=1)
    start = selected_month.replace(day=1)
    end = date(start.year + (start.month == 12), 1 if start.month == 12 else start.month + 1, 1)

    rows = Transaction.query.filter(
        Transaction.transaction_date >= start,
        Transaction.transaction_date < end,
    ).order_by(Transaction.transaction_date.asc(), Transaction.id.asc()).all()

    output = io.StringIO(newline="")
    writer = csv.writer(output)
    writer.writerow(["วันที่", "ประเภท", "ชื่อรายการ", "หมวดหมู่", "จำนวนเงิน (บาท)", "หมายเหตุ"])
    for row in rows:
        writer.writerow([
            row.transaction_date.isoformat(),
            "รายรับ" if row.kind == "income" else "รายจ่าย",
            safe_csv_text(row.title),
            safe_csv_text(row.category),
            f"{row.amount:.2f}",
            safe_csv_text(row.note),
        ])

    # UTF-8 BOM helps spreadsheet apps display Thai correctly.
    response = make_response("\ufeff" + output.getvalue())
    response.headers["Content-Type"] = "text/csv; charset=utf-8"
    response.headers["Content-Disposition"] = f"attachment; filename=finance-{start:%Y-%m}.csv"
    return response


@app.errorhandler(404)
def not_found(_error):
    return render_template("404.html"), 404


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("PORT", 5000)), debug=True)
