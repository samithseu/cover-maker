// Notebook cover template for cover-maker.
// Input arrives as JSON through sys.inputs (never interpolated as Typst code).

#let data = json(bytes(sys.inputs.at("cover")))

#let allowed-frames = (
  "/assets/frames/frame-1.svg",
  "/assets/frames/frame-2.png",
  "/assets/frames/frame-3.png",
  "/assets/frames/frame-4.png",
  "/assets/frames/frame-5.png",
  "/assets/frames/frame-6.png",
  "/assets/frames/frame-7.png",
  "/assets/frames/frame-8.png",
  "/assets/frames/frame-9.png",
  "/assets/frames/frame-10.png",
  "/assets/frames/custom-frame.png",
  "/assets/frames/custom-frame.jpg",
)

#let paper-sizes = (
  a5: (width: 148.5mm, height: 210mm),
  a4: (width: 210mm, height: 297mm),
  b5: (width: 176mm, height: 250mm),
  letter: (width: 215.9mm, height: 279.4mm),
)

#assert(type(data) == dictionary, message: "cover input must be an object")

#let read-string(key) = {
  let value = data.at(key, default: none)
  assert(value != none and type(value) == str, message: "invalid field: " + key)
  value
}

#let read-number(key, minimum, maximum) = {
  let value = data.at(key, default: none)
  assert(
    value != none and (type(value) == int or type(value) == float),
    message: "invalid field: " + key,
  )
  assert(value >= minimum and value <= maximum, message: "invalid field: " + key)
  value
}

#let school = read-string("school")
#let grade = read-string("grade")
#let name = read-string("name")
#let year = read-string("year")

#let subjects = {
  let value = data.at("subjects", default: none)
  assert(type(value) == array, message: "invalid subjects")
  assert(value.len() >= 1 and value.len() <= 20, message: "invalid subject count")
  for subject in value {
    assert(type(subject) == str, message: "invalid subject entry")
    assert(subject.len() >= 1 and subject.len() <= 80, message: "invalid subject length")
  }
  value
}

#let frame = {
  let value = data.at("frame", default: none)
  assert(type(value) == str and value in allowed-frames, message: "invalid frame")
  value
}

#let paper = {
  let value = data.at("paper", default: none)
  assert(type(value) == str and paper-sizes.at(value, default: none) != none, message: "invalid paper")
  value
}

#let paper-config = paper-sizes.at(paper)

#let panel-width = paper-config.at("width")
#let panel-height = paper-config.at("height")
#let content-width = panel-width * 116.5 / 148.5
#let content-height = panel-height * 170 / 210
#let row-height = content-height / 5

#let font-size = read-number("fontSizePt", 12, 32)
#let text-gap = read-number("textGapPt", 0, 12)

#let cover-color = {
  let value = data.at("textColor", default: none)
  assert(type(value) == array and value.len() == 3, message: "invalid textColor")
  for channel in value {
    assert(type(channel) == int and channel >= 0 and channel <= 255, message: "invalid textColor channel")
  }
  rgb(value.at(0), value.at(1), value.at(2))
}

#set page(width: panel-width * 2, height: panel-height, margin: 0pt, fill: white)
#set document(title: "Notebook Covers")
#set text(
  font: ("Inter", "Khmer Mool 1"),
  size: font-size * 1pt,
  fill: cover-color,
  hyphenate: false,
)
#set par(justify: false, leading: 0.7em, spacing: 0.7em)

#let label-line(prefix, value, bold-value: false, tracking: 0pt) = {
  let value-content = if bold-value {
    text(weight: "bold", tracking: tracking, value)
  } else {
    value
  }
  if prefix == "" {
    align(center, value-content)
  } else {
    align(center, [#prefix#value-content])
  }
}

#let cover-panel(school, grade, subject, name, year, frame) = box(
  width: panel-width,
  height: panel-height,
  clip: true,
  {
    place(
      top + left,
      image(frame, width: panel-width, height: panel-height, fit: "stretch"),
    )
    place(
      center + horizon,
      block(
        width: content-width,
        grid(
          columns: (1fr,),
          rows: (row-height, row-height, row-height, row-height, row-height),
          row-gutter: text-gap * 1pt,
          align: center + horizon,
          label-line("", school),
          label-line("ថ្នាក់ទី: ", grade, bold-value: true, tracking: 2pt),
          label-line("សៀវភៅ: ", subject),
          label-line("ឈ្មោះ: ", name),
          label-line("ឆ្នាំសិក្សា: ", year),
        ),
      ),
    )
  },
)

#let subject-count = subjects.len()

#for i in range(0, subject-count, step: 2) {
  grid(
    columns: (panel-width, panel-width),
    rows: (panel-height,),
    column-gutter: 0pt,
    row-gutter: 0pt,
    cover-panel(school, grade, subjects.at(i), name, year, frame),
    if i + 1 < subject-count {
      cover-panel(school, grade, subjects.at(i + 1), name, year, frame)
    } else {
      box(width: panel-width, height: panel-height)
    },
  )
  if i + 2 < subject-count {
    pagebreak()
  }
}
