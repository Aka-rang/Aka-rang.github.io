# frozen_string_literal: true

# Run after building. Reads rendered pages only, never runs code from articles.
require "json"
require "nokogiri"
require "uri"
require "pathname"

ROOT = Pathname(ARGV.fetch(0, "_site")).expand_path

def check(ok, message)
  abort(message) unless ok
end

def page(path)
  file = ROOT.join(path.delete_prefix("/"), "index.html")
  Nokogiri::HTML5(file.read(encoding: "UTF-8"))
end

def normalize(url)
  URI::DEFAULT_PARSER.unescape(url.split(/[?#]/).first).sub(%r{/(index\.html)?$}, "")
end

def compare(name, actual, expected)
  urls = actual.map { |url| normalize(url) }
  wanted = expected.map { |url| normalize(url) }.uniq
  duplicates = urls.tally.select { |_, count| count > 1 }.keys
  check(duplicates.empty?, "#{name} 중복 #{duplicates}")
  check(wanted.sort == urls.sort, "#{name} 누락 #{wanted - urls}, 초과 #{urls - wanted}")
  puts "#{name} #{urls.length}편"
end

def links(doc, selector)
  doc.css(selector).map { |node| node["href"] }
end

check(ROOT.join("index.html").file?, "빌드한 디렉터리를 지정하세요.")
public_urls = ROOT.glob("posts/**/index.html").map do |path|
  "/#{path.relative_path_from(ROOT).dirname}/"
end
check(!public_urls.empty?, "게시글 출력이 없습니다.")
entries = JSON.parse(ROOT.join("assets/js/data/search.json").read(encoding: "UTF-8"))
compare("검색 인덱스", entries.map { |entry| entry.fetch("url") }, public_urls)
search = page("/search/")
compare("전체 글 검색", links(search, "#results h3 a"), public_urls)
blog = page("/blog/")
solutions = links(search, '#results [data-section="ctf"] h3 a')
compare("글", links(blog, "#results h3 a"), public_urls - solutions)
check(blog.at_css('[name="section"][value="ctf"]').nil?, "글 탭에 풀이 필터가 노출됩니다.")
check(blog.at_css("[data-count]").text.to_i == blog.css("#results h3 a").size, "글 탭 편수 불일치")
compare("연도별", links(page("/archives/"), "#archives li a"), public_urls)

games = entries.select do |entry|
  entry["event"] || (entry["categories"] & %w[ctf dreamhack wargame]).any?
end
game_page = page("/writeups/")
compare("CTF·워게임", links(game_page, ".games li a"), games.map { |entry| entry["url"] })
study = entries.select { |entry| (entry["categories"] & %w[study notes]).any? || entry["study_collection"] }
study_page = page("/study/")
compare("활동", links(study_page, ".group li a"), study.map { |entry| entry["url"] })
[game_page, study_page].each do |doc|
  doc.css(".group").each do |group|
    check(group.at_css(".count").text.to_i == group.css("li a").length, "묶음 개수 불일치 #{group['id']}")
  end
end

%w[_drafts docs tools].each { |dir| check(!ROOT.join(dir).exist?, "빌드 제외 경로 노출 #{dir}") }
%w[feed.xml sitemap.xml].each do |file|
  xml = Nokogiri::XML(ROOT.join(file).read) { |config| config.strict.nonet }
  check(xml.root, "#{file} 형식 오류")
end
puts "사이트 검사 통과"
