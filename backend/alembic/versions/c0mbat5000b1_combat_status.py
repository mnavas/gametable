"""Combat tracker on the campaign; hit points and conditions on tokens.

Revision ID: c0mbat5000b1
Revises: c4rd5000a1b2
Create Date: 2026-12-26

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "c0mbat5000b1"
down_revision: Union[str, None] = "c4rd5000a1b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("campaigns", sa.Column("combat", postgresql.JSONB(astext_type=sa.Text()), nullable=True))
    op.add_column("tokens", sa.Column("hp", sa.Integer(), nullable=True))
    op.add_column("tokens", sa.Column("hp_max", sa.Integer(), nullable=True))
    op.add_column("tokens", sa.Column("conditions", postgresql.JSONB(astext_type=sa.Text()),
                                      server_default=sa.text("'[]'::jsonb"), nullable=False))


def downgrade() -> None:
    op.drop_column("tokens", "conditions")
    op.drop_column("tokens", "hp_max")
    op.drop_column("tokens", "hp")
    op.drop_column("campaigns", "combat")
