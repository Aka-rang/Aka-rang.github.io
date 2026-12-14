# frozen_string_literal: true

require "cgi"

# Build one index from the same public documents used by Jekyll's paginator.
module BlogCatalog
  FIELDS = { "web" => "Web", "pwn" => "Pwn", "crypto" => "Crypto",
             "misc" => "Misc", "forensics" => "Forensics", "windows" => "Windows",
             "reversing" => "Reversing", "rev" => "Reversing" }.freeze

  def self.classify(post, sections)
    data = post.data
    categories = Array(data["categories"])
    tags = Array(data["tags"])
    platform = data["platform"] || ("Dreamhack" if (categories + tags).include?("dreamhack"))
    study = data["study_collection"]
    event = data["ctf_event"] || platform
    game = event || data["section"] == "ctf" || (categories & %w[ctf writeup wargame]).any? || tags.include?("wargame")
    if game
      data["event"] = event || study || "기타"
      data["problem"] = data["challenge"] || data["study_problem"] || data["title"]
      field = data["challenge_category"] || data["study_area"] || categories.find { |c| FIELDS.key?(c.downcase) }
      data["area"] = field || "기타"
      key = field.to_s.split("/").first.to_s.strip.downcase
      data["discipline"] = FIELDS.fetch(key, data["area"])
      data["area"] = data["discipline"] unless field.to_s.include?("/")
      data["level"] = data["difficulty"] || data["study_level"]
    end
    data["activity"] = study || data["activity"] || data["event"]
    data["study_group"] = study || "기타 공부 기록" if study || (categories & %w[study notes]).any?
    data["section"] ||= "ctf" if game
    data["section_name"] = sections.fetch(data["section"], "기타")
    data["kind"] = data["post_type"] || data["study_category"]
    data["kind"] ||= (platform ? "워게임 노트" : "CTF 풀이") if game
    data["key_tags"] = (tags - %w[hskf writeup hactor-ctf wargame dreamhack]).first(3)
    data["key_tags"] = tags.first(3) if data["key_tags"].empty?
  end

  def self.listing(posts)
    {
      "posts" => posts,
      "tags" => posts.flat_map { |p| Array(p.data["tags"]) }.uniq.sort,
      "activities" => posts.flat_map { |p| p.data.values_at("activity", "event") }.compact.uniq
    }
  end

  def self.build(site)
    posts = site.posts.docs.reverse.uniq { |doc| doc.url.sub(%r{/(index\.html)?$}, "") }
    posts.each { |post| classify(post, site.data["sections"]) }
    featured = posts.select { |p| p.data["featured"] }
                    .sort_by { |p| [Integer(p.data["featured"], exception: false) || 100, -p.date.to_i] }.first(3)
    # Participation reviews belong to both the activity section and their event.
    articles = posts.reject { |p| p.data["section"] == "ctf" }
    games = posts.select { |p| p.data["event"] }
    studies = posts.select { |p| p.data["study_group"] }
    projects = site.collections.fetch("projects").docs.sort_by { |p| p.data.fetch("order", 100) }
    # A featured problem still counts towards the date and total of its event.
    groups = posts.group_by { |p| p.data["ctf_event"] || p.url }
    recent = groups.values.reject { |items| items.one? && featured.include?(items.first) }.first(6)
    site.data["catalog"] = {
      "posts" => posts, "featured" => featured, "recent" => recent, "projects" => projects,
      "games" => games, "studies" => studies,
      "blog" => listing(articles), "search" => listing(posts)
    }
    # Never infer editorial dates from template or front matter commits.
    site.pages.each do |page|
      next unless page.pager && page.pager.page > 1

      page.data["nav"] = "blog"
      page.data["title"] = "글 모음 · #{page.pager.page}페이지"
      page.data["description"] = "작성일 순으로 모아 보는 한혁의 기술 블로그 글 목록입니다."
    end
  end

  module Filters
    # Kramdown already assigned the canonical ids, including duplicate suffixes.
    def article_headings(html)
      html.scan(/<h([23]) id="([^"]+)"[^>]*>(.*?)<\/h\1>/m).map do |level, id, label|
        { "level" => level, "id" => id, "label" => CGI.unescapeHTML(label.gsub(/<[^>]*>/, "")) }
      end
    end

    def related_reading(items, page)
      candidates = items.reject { |p| p.url == page["url"] }
      scored = candidates.filter_map do |p|
        score = (Array(p.data["tags"]) & Array(page["tags"]) - %w[hskf writeup hactor-ctf]).size
        score += 2 if page["event"] && page["event"] == p.data["event"]
        score += 1 if page["study_category"] && page["study_category"] == p.data["study_category"]
        [score, p] if score.positive?
      end
      scored.sort_by { |score, p| [-score, -p.date.to_i, p.url] }.first(3).map(&:last)
    end

    # Only prose goes into text search. Leave code, line numbers and markup out.
    def search_text(html)
      text = html.to_s.gsub(%r{<(pre|script|style)\b[^>]*>.*?</\1>}mi, " ").gsub(/<[^>]*>/, " ")
      CGI.unescapeHTML(text).gsub(/[[:space:]]+/, " ").strip
    end
  end
end

Jekyll::Hooks.register :site, :pre_render do |site|
  BlogCatalog.build(site)
end
Liquid::Template.register_filter(BlogCatalog::Filters)
