"""Fetch a public OA link with verified TLS, a pinned address and bounded redirects."""
import http.client
import ipaddress
import socket
import ssl
import sys
import urllib.parse as url
from html.parser import HTMLParser

LIMIT = 8 * 1024 * 1024


class Links(HTMLParser):
    pdf = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta" and (a.get("name") or "").lower() == "citation_pdf_url":
            self.pdf = a.get("content")


def resolve(value):
    if any(ord(c) < 32 for c in value) or "\\" in value or len(value) > 4096:
        raise ValueError("invalid URL")
    u = url.urlsplit(value)
    if u.scheme != "https" or not u.hostname or u.port not in (None, 443) or u.username is not None:
        raise ValueError("HTTPS publisher link required")
    host = u.hostname.encode("idna").decode("ascii")
    addrs = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    for _, _, _, _, addr in addrs:
        ip = ipaddress.ip_address(addr[0])
        if not ip.is_global or ip.is_multicast or ip.is_reserved or getattr(ip, "ipv4_mapped", None):
            raise ValueError("non-public destination")
    addr = next((a for a in addrs if a[0] == socket.AF_INET), addrs[0])
    return u, host, addr


def request(value):
    u, host, (family, kind, proto, _, address) = resolve(value)
    ctx = ssl.create_default_context()
    with socket.socket(family, kind, proto) as sock:
        sock.settimeout(9)
        sock.connect(address)
        with ctx.wrap_socket(sock, server_hostname=host) as tls:
            c = http.client.HTTPSConnection(host, context=ctx)
            c.sock = tls
            path = url.quote(u.path or "/", safe="/%:@!$&'()*+,;=-._~")
            if u.query:
                path += "?" + url.quote(u.query, safe="/?:@!$&'()*+,;=%-._~")
            c.request("GET", path, headers={"User-Agent": "HO2-Research/1.5", "Accept": "application/pdf,text/html;q=0.5"})
            with c.getresponse() as r:
                if r.status in (301, 302, 303, 307, 308):
                    return url.urljoin(value, r.getheader("Location", "")), None
                if r.status != 200:
                    raise ValueError("HTTP " + str(r.status))
                if int(r.getheader("Content-Length", "0")) > LIMIT:
                    raise ValueError("file too large")
                data = r.read(LIMIT + 1)
                if len(data) > LIMIT:
                    raise ValueError("file too large")
                if b"%PDF-" in data[:1024]:
                    return None, data
                parser = Links()
                parser.feed(data[:512000].decode("utf-8", "ignore"))
                if parser.pdf:
                    return url.urljoin(value, parser.pdf), None
                raise ValueError("no open PDF")


if __name__ == "__main__":
    try:
        current = sys.stdin.buffer.read(4097).decode("utf-8")
        seen = set()
        for _ in range(5):
            if current in seen:
                break
            seen.add(current)
            current, pdf = request(current)
            if pdf:
                sys.stdout.buffer.write(pdf)
                sys.exit(0)
        raise ValueError("redirect limit")
    except Exception as exc:
        print(str(exc)[:140], file=sys.stderr)
        sys.exit(1)
