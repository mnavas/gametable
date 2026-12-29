"""`./gametable password`: a new password for someone locked out, from the server itself.

Reads the email and the new password from standard input, so neither ends up in the
process list or the shell history.
"""
import sys
from datetime import datetime, timezone

from sqlalchemy import func, select

from .database import SessionLocal
from .models import User
from .security import hash_password


def main() -> int:
    email, password = sys.stdin.readline().strip(), sys.stdin.readline().rstrip("\n")
    if len(password) < 8:
        print("The password needs at least 8 characters.")
        return 1
    with SessionLocal() as db:
        user = db.scalar(select(User).where(func.lower(User.email) == email.lower()))
        if not user:
            admins = db.scalars(select(User.email).where(User.is_admin)).all()
            print(f"There is no account with the email {email}. Administrators here: {', '.join(admins)}")
            return 1
        user.password_hash, user.password_changed_at = hash_password(password), datetime.now(timezone.utc)
        db.commit()
    print("Password changed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
