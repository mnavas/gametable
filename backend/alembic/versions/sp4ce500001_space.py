"""Who still comes, what each campaign was last used for, and how much space a DM may take.

Revision ID: sp4ce500001
Revises: tav3rn500001
Create Date: 2026-12-29

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "sp4ce500001"
down_revision: Union[str, None] = "tav3rn500001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("last_seen", sa.DateTime(timezone=True), nullable=True))
    op.add_column("users", sa.Column("space_mb", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("notices", postgresql.JSONB(astext_type=sa.Text()),
                                     server_default=sa.text("'[]'::jsonb"), nullable=False))
    op.add_column("campaigns", sa.Column("last_opened", sa.DateTime(timezone=True), nullable=True))
    op.add_column("campaigns", sa.Column("last_played", sa.DateTime(timezone=True), nullable=True))
    # Nobody wrote down visits before. The last thing they made or rolled is the best trace there is.
    op.execute("""
        UPDATE campaigns c SET last_opened = GREATEST(c.created_at,
            (SELECT max(created_at) FROM dice_rolls WHERE campaign_id = c.id),
            (SELECT max(updated_at) FROM cards WHERE campaign_id = c.id),
            (SELECT max(created_at) FROM maps WHERE campaign_id = c.id),
            (SELECT max(created_at) FROM notes WHERE campaign_id = c.id),
            (SELECT max(created_at) FROM creatures WHERE campaign_id = c.id),
            (SELECT max(created_at) FROM gallery_images WHERE campaign_id = c.id)),
          last_played = (SELECT max(created_at) FROM dice_rolls WHERE campaign_id = c.id AND roller_type = 'player')
    """)
    op.execute("""
        UPDATE users u SET last_seen = GREATEST(u.created_at,
            (SELECT max(last_opened) FROM campaigns WHERE owner_id = u.id))
    """)
    # The house page says from when the dates are real visits, if somebody was here before.
    op.execute("""
        INSERT INTO house_settings (key, value)
        SELECT 'visits_since', to_jsonb(now()) WHERE EXISTS (SELECT 1 FROM users)
    """)


def downgrade() -> None:
    op.execute("DELETE FROM house_settings WHERE key = 'visits_since'")
    for col in ("last_played", "last_opened"):
        op.drop_column("campaigns", col)
    for col in ("notices", "space_mb", "last_seen"):
        op.drop_column("users", col)
