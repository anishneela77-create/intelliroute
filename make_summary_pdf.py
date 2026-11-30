import os

def make_pdf(filename, lines):
    # Minimal pure-Python PDF generator (Helvetica, clean layout, no external packages)
    page_w, page_h = 612, 792
    y = 740
    content_ops = ["BT"]
    for text, size, bold in lines:
        if y < 60:
            break
        font = "/F2" if bold else "/F1"
        safe = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        content_ops.append(f"{font} {size} Tf")
        content_ops.append(f"1 0 0 1 54 {y} Tm")
        content_ops.append(f"({safe}) Tj")
        y -= (size + 8)
    content_ops.append("ET")
    stream = "\n".join(content_ops).encode("latin-1", errors="replace")

    objs = []
    objs.append(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n")
    objs.append(b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n")
    objs.append(
        f"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 {page_w} {page_h}] "
        f"/Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >> endobj\n".encode("ascii")
    )
    objs.append(b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n")
    objs.append(b"5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >> endobj\n")
    objs.append(
        f"6 0 obj << /Length {len(stream)} >> stream\n".encode("ascii")
        + stream
        + b"\nendstream endobj\n"
    )

    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)

    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets:
        out.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    out.extend(
        f"trailer << /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("ascii")
    )

    with open(filename, "wb") as f:
        f.write(out)

lines = [
    ("IntelliRoute - AI Smart Traffic Navigation", 20, True),
    ("Competition Theme: Artificial Intelligence (AI) for Better Life", 12, True),
    ("", 8, False),
    ("Live Deployments & Source Code", 14, True),
    ("1. Vercel (Primary):            https://intelliroute-bf2t.vercel.app", 10, False),
    ("   Vercel (Git Main):           https://intelliroute-bf2t-git-main-anishneela77-create.vercel.app", 10, False),
    ("   Vercel (Deployment):         https://intelliroute-bf2t-pbdlqtuwh-anishneela77-create.vercel.app", 10, False),
    ("2. Render (Full-Stack):         https://intelliroute-8qtk.onrender.com", 10, False),
    ("3. Railway (Full-Stack):        https://web-production-2251cbda.up.railway.app", 10, False),
    ("4. PythonAnywhere (Full-Stack): https://anish77.pythonanywhere.com", 10, False),
    ("5. GitHub Repository:           https://github.com/anishneela77-create/intelliroute", 10, False),
    ("", 8, False),
    ("Core Features", 14, True),
    ("- All-India Local Place Search & Highway Routing (OpenStreetMap + OSRM)", 11, False),
    ("- Automatic Fastest Route Selection & Realistic Car-Speed HUD", 11, False),
    ("- Search Along Route: Food & Dhabas, Washrooms, Fuel & EV, Hotels & Stay", 11, False),
    ("- Automatic Mobile GPS Crowd Detection (18 clustered signals < 8 km/h)", 11, False),
    ("- Corridor-Filtered WhatsApp Alerts + Cross-Browser Website Notifications", 11, False),
    ("- Real-Time Alternate Route Detour (Choose Alternate Route button)", 11, False),
    ("", 8, False),
    ("Quick Demo Flow", 14, True),
    ("1. Enter a WhatsApp number in '+91 Driver Phone' and click Save (saved to device).", 11, False),
    ("2. Search any origin/destination across India (e.g. Kamareddy -> Hyderabad).", 11, False),
    ("3. Click 'GPS Crowd' on the left dock to simulate 18 slow mobile GPS signals.", 11, False),
    ("4. Show the real WhatsApp alert + on-screen popup, then click Choose Alternate Route.", 11, False),
]

out_path = r"C:\Users\Admin\Downloads\intelli\IntelliRoute_Deployment_Summary.pdf"
make_pdf(out_path, lines)
print("Created PDF:", out_path, "Size:", os.path.getsize(out_path), "bytes")
