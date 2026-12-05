from fastapi import APIRouter, Depends, HTTPException, Response

from lib.auth import COOKIE, cookie_secure, create_session, current_user, get_settings_doc, hash_pin
from lib.db import db
from lib.outlets import OUTLET_NAMA, OUTLETS, check_outlet, ensure_employees
from models.common import LoginRequest, Me, OkResponse, Outlet

router = APIRouter()


def _me(user: dict) -> Me:
    o = user.get("outlet")
    return Me(role=user["role"], nama=user["nama"], outlet=o, outlet_nama=OUTLET_NAMA.get(o) if o else None)


@router.get("/outlets", response_model=list[Outlet])
async def outlets():
    return OUTLETS


@router.post("/auth/login", response_model=Me)
async def login(body: LoginRequest, response: Response):
    s = await get_settings_doc()
    await ensure_employees()
    h = hash_pin(body.pin.strip())
    if h == s["pins"]["pemilik"]:
        user = {"role": "pemilik", "nama": "Pemilik", "outlet": None}
        token = await create_session("pemilik", "Pemilik")
    else:
        emp = await db.employees.find_one({"pin_hash": h, "aktif": True})
        if not emp:
            raise HTTPException(401, "PIN salah")
        outlet = check_outlet(body.outlet)
        user = {"role": "kasir", "nama": emp["nama"], "outlet": outlet}
        token = await create_session("kasir", emp["nama"], emp["id"], outlet)
    response.set_cookie(COOKIE, token, httponly=True, samesite="lax", secure=cookie_secure(), max_age=60 * 60 * 24 * 30)
    return _me(user)


@router.get("/auth/me", response_model=Me)
async def me(user: dict = Depends(current_user)):
    return _me(user)


@router.post("/auth/logout", response_model=OkResponse)
async def logout(response: Response, user: dict = Depends(current_user)):
    await db.sessions.delete_one({"token": user["token"]})
    response.delete_cookie(COOKIE)
    return OkResponse()
