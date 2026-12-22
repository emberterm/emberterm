use super::*;

#[test]
fn text_from_a_program_stays_text() {
    let xml = toast_xml("EmberTerm · <b>", "a & b </text><actions/> \"q\"").unwrap();
    let out = xml.GetXml().unwrap().to_string();
    assert!(out.contains("EmberTerm · &lt;b&gt;"), "{out}");
    assert!(
        out.contains("a &amp; b &lt;/text&gt;&lt;actions/&gt;"),
        "{out}"
    );
    assert!(!out.contains("<actions"), "{out}");
}
