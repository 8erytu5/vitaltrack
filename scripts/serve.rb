#!/usr/bin/env ruby
# Zero-dependency static HTTP server for VitalTrack (avoids macOS Ruby 2.6 WEBrick sendfile bug)
require 'socket'
require 'uri'

PORT = (ARGV[0] || 8765).to_i
ROOT = File.expand_path('..', __dir__)

MIME = {
  '.html' => 'text/html; charset=utf-8',
  '.css' => 'text/css; charset=utf-8',
  '.js' => 'application/javascript; charset=utf-8',
  '.json' => 'application/json; charset=utf-8',
  '.webmanifest' => 'application/manifest+json; charset=utf-8',
  '.svg' => 'image/svg+xml',
  '.png' => 'image/png',
  '.ico' => 'image/x-icon',
  '.txt' => 'text/plain; charset=utf-8'
}

server = TCPServer.new('127.0.0.1', PORT)
$stdout.sync = true
puts "VitalTrack server listening on http://localhost:#{PORT}"

loop do
  client = server.accept
  Thread.new(client) do |sock|
    begin
      req_line = sock.gets
      next unless req_line
      method, raw_path = req_line.split(' ')
      while (h = sock.gets) && h.strip != ''; end

      path = URI.decode_www_form_component(raw_path.to_s.split('?').first.to_s)
      path = '/index.html' if path == '/' || path.empty?
      full = File.expand_path(File.join(ROOT, path))

      if full.start_with?(ROOT) && File.file?(full)
        body = File.binread(full)
        ct = MIME[File.extname(full).downcase] || 'application/octet-stream'
        sock.write "HTTP/1.1 200 OK\r\nContent-Type: #{ct}\r\nContent-Length: #{body.bytesize}\r\nConnection: close\r\n\r\n"
        sock.write body unless method == 'HEAD'
      else
        body = 'Not Found'
        sock.write "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: #{body.bytesize}\r\nConnection: close\r\n\r\n#{body}"
      end
    rescue => e
      # ignore client disconnects
    ensure
      sock.close rescue nil
    end
  end
end
