"""Dia de referência da cota do YouTube (zera à meia-noite no horário do Pacífico)."""
from zoneinfo import ZoneInfo

PACIFICO = ZoneInfo("America/Los_Angeles")


def dia_da_cota(momento):
    return momento.astimezone(PACIFICO).date()
