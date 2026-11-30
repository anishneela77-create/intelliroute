import os

def make_pdf(filename, lines):
    page_w, page_h = 612, 792
    y = 748
    content_ops = ["BT"]
    for text, size, bold in lines:
        if y < 48:
            break
        font = "/F2" if bold else "/F1"
        safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        content_ops.append(f"{font} {size} Tf")
        content_ops.append(f"1 0 0 1 46 {y} Tm")
        content_ops.append(f"({safe}) Tj")
        y -= (size + 6)
    content_ops.append("ET")
    stream = "\n".join(content_ops).encode("latin-1", errors="replace")

    objs = [
        b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n",
        b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n",
        f"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 {page_w} {page_h}] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj\n".encode("ascii"),
        b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
        b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n",
        f"6 0 obj << /Length {len(stream)} >> stream\n".encode("ascii") + stream + b"\nendstream endobj\n",
    ]

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii"))

    with open(filename, "wb") as f:
        f.write(out)

lines = [
    ("IntelliRoute - Emergency Context & Recovery Sheet", 17, True),
    ("Theme: Artificial Intelligence (AI) for Better Life | Pure Software (No Hardware)", 10, True),
    ("", 5, False),
    ("1. Live URLs & GitHub", 12, True),
    ("- Vercel (Primary):     https://intelliroute-bf2t.vercel.app", 9.5, False),
    ("- Vercel (Git Main):    https://intelliroute-bf2t-git-main-anishneela77-create.vercel.app", 9.5, False),
    ("- Vercel (Deployment):  https://intelliroute-bf2t-pbdlqtuwh-anishneela77-create.vercel.app", 9.5, False),
    ("- Render:               https://intelliroute-8qtk.onrender.com", 9.5, False),
    ("- Railway:              https://web-production-2251cbda.up.railway.app", 9.5, False),
    ("- PythonAnywhere:       https://anish77.pythonanywhere.com", 9.5, False),
    ("- GitHub:               https://github.com/anishneela77-create/intelliroute", 9.5, False),
    ("", 5, False),
    ("2. Architecture & Key Files", 12, True),
    ("- server.py: Python HTTP + API server (/api/route, /api/route/alternate, /api/geocode,", 9.5, False),
    ("  /api/drivers/register, /api/alerts/broadcast, /api/alerts/latest). Reads $PORT.", 9.5, False),
    ("- app.js: Leaflet map, 1-finger drag, All-India Nominatim + OSRM routing, realistic car", 9.5, False),
    ("  speed (~90 km/h at 1x), localStorage phone persistence, Edit/Save, GPS Crowd, polling.", 9.5, False),
    ("- notification_gateway.py: Corridor-filtered WhatsApp alerts via Green-API (1s cooldown).", 9.5, False),
    ("- api/index.py & vercel.json: Vercel Python serverless adapter preserving /api/* paths.", 9.5, False),
    ("- Dockerfile, Procfile, requirements.txt: Container & PaaS deploy configs.", 9.5, False),
    ("", 5, False),
    ("3. Environment Variables (Set on Vercel / Render / Railway / PythonAnywhere)", 12, True),
    ("- GREEN_API_ID_INSTANCE = 710722816562", 9.5, False),
    ("- GREEN_API_TOKEN_INSTANCE = 3397bd8f4b1942fa8fce6ae4f0644442d86c63bb0e8c4f49bb", 9.5, False),
    ("- Local secret file (excluded from GitHub): whatsapp_config.env", 9.5, False),
    ("", 5, False),
    ("4. Emergency Commands (If Running From Pendrive on Another Laptop)", 12, True),
    ("- Start locally:  python server.py   -> open http://127.0.0.1:5500", 9.5, False),
    ("- Push to GitHub: python upload_to_github.py", 9.5, False),
    ("- Note: If testing with +917386538415, WhatsApp puts self-messages in '(You)' chat.", 9.5, False),
    ("- Note: For demo, enter any number in '+91 Driver Phone', click Save, then 'GPS Crowd'.", 9.5, False),
]

out_path = r"C:\Users\Admin\Downloads\intelli\IntelliRoute_Emergency_Context.pdf"
make_pdf(out_path, lines)
print("Created PDF:", out_path, "Size:", os.path.getsize(out_path), "bytes")
