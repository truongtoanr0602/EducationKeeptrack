using System.Globalization;
using System.Text;

/// <summary>
/// Draws the evaluation as static SVG files: ROC curves, calibration and log loss. It only reads the predictions
/// Program.cs already scored, so a chart can never disagree with the tables of the report.
/// </summary>
internal sealed class Charts
{
    private const string Bkt = "BKT, tham số mặc định", Last = "Lần gần nhất", Mean = "Trung bình các lần", Rule = "Quy tắc mức đạt hiện tại (hiệu chỉnh)";
    private const string Ink = "#191919", Muted = "#666666", Grid = "#e4e4e4", Gray = "#9a9a9a";
    private static readonly (string Name, string Label, string Color)[] Series =
        [(Bkt, "BKT (tham số mặc định)", "#257de0"), (Last, "Lần gần nhất", "#f47230"), (Mean, "Trung bình các lần", "#00b894"), (Rule, "Quy tắc hiện tại", Gray)];
    private static readonly (string Kind, string Title)[] Panels = [("well-specified", "Bộ sinh đúng giả định"), ("misspecified", "Bộ sinh sai giả định")];
    private const int Left = 56, Top = 84, Size = 300, Gap = 70, Width = Left + Size + Gap + Size + 24;

    // [kind][method] -> one list of (score, passed) per seed
    private readonly Dictionary<string, Dictionary<string, List<IReadOnlyList<(double Score, bool Label)>>>> data = [];

    public void Add(string kind, string method, IReadOnlyList<(double Score, bool Label)> points)
    {
        if (!data.TryGetValue(kind, out var methods)) data[kind] = methods = [];
        if (!methods.TryGetValue(method, out var seeds)) methods[method] = seeds = [];
        seeds.Add(points);
    }

    public void Write(string directory, Func<IReadOnlyList<(double Score, bool Label)>, double> logLoss)
    {
        Directory.CreateDirectory(directory);
        Save(directory, "roc.svg", Roc());
        Save(directory, "hieu-chinh.svg", Calibration());
        Save(directory, "log-loss.svg", LogLossBars(logLoss));
    }

    // ---------- ROC: true positive rate averaged over the seeds at fixed false positive rates ----------
    private string Roc()
    {
        var svg = Open("Đường ROC: phân biệt lần tới đạt hay không đạt", "Trung bình các hạt giống. Đường càng sát góc trên bên trái càng tốt; đường đứt là đoán ngẫu nhiên.");
        Legend(svg, Series);
        for (var p = 0; p < Panels.Length; p++)
        {
            Frame(svg, p, "Tỷ lệ báo đạt nhầm", p == 0 ? "Tỷ lệ báo đạt đúng" : null);
            foreach (var (name, _, color) in Series.Reverse())
            {
                var curves = data[Panels[p].Kind][name].Select(RocPoints).ToList();
                Line(svg, p, Enumerable.Range(0, 21).Select(i => i / 20.0).Select(x => (x, x == 0 ? 0 : curves.Average(c => At(c, x)))), color);
            }
        }
        return Close(svg);
    }
    private static List<(double X, double Y)> RocPoints(IReadOnlyList<(double Score, bool Label)> points)
    {
        double positives = points.Count(x => x.Label), negatives = points.Count - positives, tp = 0, fp = 0;
        var curve = new List<(double, double)> { (0, 0) };
        foreach (var tie in points.GroupBy(x => x.Score).OrderByDescending(g => g.Key))
        {
            tp += tie.Count(x => x.Label); fp += tie.Count(x => !x.Label);
            curve.Add((fp / negatives, tp / positives));
        }
        return curve;
    }
    private static double At(List<(double X, double Y)> curve, double x)
    {
        var i = curve.FindIndex(c => c.X >= x);
        if (i <= 0) return curve[Math.Max(i, 0)].Y;
        var (a, b) = (curve[i - 1], curve[i]);
        return b.X == a.X ? b.Y : a.Y + (b.Y - a.Y) * (x - a.X) / (b.X - a.X);
    }

    // ---------- calibration: predicted probability against how often it came true ----------
    private string Calibration()
    {
        var shown = Series.Take(3).ToArray();
        var svg = Open("Độ hiệu chỉnh: xác suất dự đoán có đúng với thực tế không", "Gộp mọi hạt giống, chia 10 khoảng xác suất. Càng sát đường chéo đứt càng đáng tin.");
        foreach (var (_, _, color) in shown)
            svg.AppendLine($"<marker id=\"d{color[1..]}\" viewBox=\"0 0 10 10\" refX=\"5\" refY=\"5\" markerWidth=\"10\" markerHeight=\"10\" markerUnits=\"userSpaceOnUse\"><circle cx=\"5\" cy=\"5\" r=\"4\" fill=\"{color}\" stroke=\"#fff\" stroke-width=\"2\"/></marker>");
        Legend(svg, shown);
        for (var p = 0; p < Panels.Length; p++)
        {
            Frame(svg, p, "Xác suất đạt do mô hình dự đoán", p == 0 ? "Tỷ lệ đạt thực tế" : null);
            foreach (var (name, _, color) in shown.Reverse())
            {
                var bins = Bins(data[Panels[p].Kind][name].SelectMany(x => x)).Where(b => b.Count >= 100).ToList();
                Line(svg, p, bins.Select(b => (b.Predicted, b.Actual)), color, dots: true);
            }
        }
        return Close(svg);
    }
    private static IEnumerable<(int Count, double Predicted, double Actual)> Bins(IEnumerable<(double Score, bool Label)> points) =>
        points.GroupBy(x => Math.Min(9, (int)(x.Score * 10))).OrderBy(g => g.Key).Select(g => (g.Count(), g.Average(x => x.Score), g.Average(x => x.Label ? 1.0 : 0.0)));

    /// <summary>Expected calibration error: the mean gap to the diagonal, weighted by how many predictions fall in each bin.</summary>
    public double CalibrationError(string kind, string method)
    {
        var points = data[kind][method].SelectMany(x => x).ToList();
        return Bins(points).Sum(b => b.Count * Math.Abs(b.Predicted - b.Actual)) / points.Count;
    }

    // ---------- log loss: mean over the seeds, whisker = one standard deviation ----------
    private string LogLossBars(Func<IReadOnlyList<(double Score, bool Label)>, double> logLoss)
    {
        const int row = 34, height = Top + 6 * row + 52; const double max = 1.0;
        var svg = Open("Log loss của các phương pháp (càng ngắn càng tốt)", "Trung bình và độ lệch chuẩn trên các hạt giống. Xanh: hai biến thể BKT.", height);
        for (var p = 0; p < Panels.Length; p++)
        {
            double Px(double v) => 190 + p * 290 + v / max * 220;
            svg.AppendLine(Text(Px(0), Top - 14, Panels[p].Title, Ink, 13, weight: 600));
            foreach (var tick in new[] { 0, 0.25, 0.5, 0.75, 1 })
            {
                svg.AppendLine($"<path d=\"M{N(Px(tick))} {Top}V{Top + 6 * row}\" stroke=\"{Grid}\"/>");
                svg.AppendLine(Text(Px(tick), Top + 6 * row + 18, N(tick, 2), Muted, 11, "middle"));
            }
            var i = 0;
            foreach (var (method, seeds) in data[Panels[p].Kind])
            {
                var values = seeds.Select(logLoss).ToList(); var mean = values.Average();
                var sd = Math.Sqrt(values.Sum(v => (v - mean) * (v - mean)) / (values.Count - 1));
                double y = Top + i++ * row + 8, end = Px(mean);
                if (p == 0) svg.AppendLine(Text(182, y + 13, Short(method), Ink, 12, "end"));
                svg.AppendLine($"<path d=\"M{N(Px(0))} {N(y)}H{N(end - 4)}q4 0 4 4v10q0 4 -4 4H{N(Px(0))}z\" fill=\"{(method.StartsWith("BKT") ? "#257de0" : Gray)}\"/>");
                svg.AppendLine($"<path d=\"M{N(Px(mean - sd))} {N(y + 9)}H{N(Px(mean + sd))}\" stroke=\"{Ink}\" stroke-width=\"1.5\"/>");
                svg.AppendLine(Text(Px(mean + sd) + 6, y + 13, N(mean, 2), Ink, 12));
            }
        }
        return Close(svg);
    }
    private static string Short(string method) => method switch
    {
        "Hằng số (tỷ lệ đạt chung)" => "Hằng số", Rule => "Quy tắc hiện tại", Bkt => "BKT mặc định",
        "BKT, tham số học từ dữ liệu huấn luyện" => "BKT học tham số", _ => method,
    };

    // ---------- drawing ----------
    private static double X(int panel, double v) => Left + panel * (Size + Gap) + v * Size;
    private static double Y(double v) => Top + (1 - v) * Size;
    private static string N(double v, int digits = 1) => v.ToString(digits switch { 0 => "0", 2 => "0.00", _ => "0.#" }, CultureInfo.InvariantCulture);
    private static string Text(double x, double y, string text, string color, int size, string anchor = "start", int weight = 400, string extra = "") =>
        $"<text x=\"{N(x)}\" y=\"{N(y)}\" font-size=\"{size}\" fill=\"{color}\"{(anchor == "start" ? "" : $" text-anchor=\"{anchor}\"")}{(weight == 400 ? "" : $" font-weight=\"{weight}\"")}{extra}>{text}</text>";
    private static StringBuilder Open(string title, string note, int height = Top + Size + 52) =>
        new StringBuilder($"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 {Width} {height}\" font-family=\"Segoe UI, Arial, sans-serif\" role=\"img\" aria-label=\"{title}\">\n<rect width=\"{Width}\" height=\"{height}\" fill=\"#fff\"/>\n")
            .Append(Text(16, 22, title, Ink, 16, weight: 600)).Append('\n').Append(Text(16, 40, note + " Dữ liệu mô phỏng.", Muted, 12)).Append('\n');
    private static void Legend(StringBuilder svg, IEnumerable<(string Name, string Label, string Color)> items)
    {
        double x = 16;
        foreach (var (_, label, color) in items)
        {
            svg.AppendLine($"<path d=\"M{N(x)} 56h16\" stroke=\"{color}\" stroke-width=\"3\"/>").AppendLine(Text(x + 22, 60, label, Ink, 12));
            x += 46 + label.Length * 6.6;
        }
    }
    private static void Frame(StringBuilder svg, int panel, string xLabel, string? yLabel)
    {
        svg.AppendLine(Text(X(panel, 0), Top - 6, Panels[panel].Title, Ink, 13, weight: 600));
        foreach (var tick in new[] { 0, 0.25, 0.5, 0.75, 1 })
        {
            svg.AppendLine($"<path d=\"M{N(X(panel, 0))} {N(Y(tick))}h{Size}\" stroke=\"{Grid}\"/>");
            svg.AppendLine(Text(X(panel, 0) - 6, Y(tick) + 4, N(tick * 100) + "%", Muted, 11, "end")).AppendLine(Text(X(panel, tick), Top + Size + 16, N(tick * 100) + "%", Muted, 11, "middle"));
        }
        svg.AppendLine($"<path d=\"M{N(X(panel, 0))} {N(Y(0))}L{N(X(panel, 1))} {N(Y(1))}\" stroke=\"{Muted}\" stroke-width=\"1.5\" stroke-dasharray=\"6 4\"/>");
        svg.AppendLine(Text(X(panel, 0.5), Top + Size + 38, xLabel, Muted, 12, "middle"));
        if (yLabel is not null) svg.AppendLine(Text(14, Y(0.5), yLabel, Muted, 12, "middle", extra: $" transform=\"rotate(-90 14 {N(Y(0.5))})\""));
    }
    private static void Line(StringBuilder svg, int panel, IEnumerable<(double X, double Y)> points, string color, bool dots = false) =>
        svg.AppendLine($"<polyline points=\"{string.Join(' ', points.Select(p => $"{N(X(panel, p.X), 0)},{N(Y(p.Y), 0)}"))}\" fill=\"none\" stroke=\"{color}\" stroke-width=\"2\" stroke-linejoin=\"round\"{(dots ? $" marker-start=\"url(#d{color[1..]})\" marker-mid=\"url(#d{color[1..]})\" marker-end=\"url(#d{color[1..]})\"" : "")}/>");
    private static string Close(StringBuilder svg) => svg.Append("</svg>\n").ToString();
    private static void Save(string directory, string name, string svg)
    {
        File.WriteAllText(Path.Combine(directory, name), svg.ReplaceLineEndings("\n"), new UTF8Encoding(false));
        Console.WriteLine($"Wrote {Path.Combine(directory, name)}");
    }
}
