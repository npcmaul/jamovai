from __future__ import annotations

from dataclasses import dataclass

from app.schemas.explain import ExplainContextPayload, ExplanationDepth


@dataclass(frozen=True, slots=True)
class _Concept:
    eli5: str
    eli5_alt: str
    plain: str
    bridge: str
    standard: str
    technical: str


def _concept(eli5: str, plain: str, standard: str, technical: str) -> _Concept:
    return _Concept(eli5, f"Also: {eli5}", plain, f"Thus: {plain}", standard, technical)


_CONCEPTS: dict[str, _Concept] = {
    "f": _Concept(
        eli5=(
            "Think of a referee checking whether teams really differ or just got lucky. "
            "A bigger number means team averages sit farther apart than scores inside each team."
        ),
        eli5_alt=(
            "Picture classrooms comparing test scores. This number grows when class averages "
            "separate more clearly than the mixed scores inside each class."
        ),
        plain=(
            "F compares how far apart the group averages are with how much scores differ inside "
            "each group. A larger F suggests the group averages are not all the same."
        ),
        bridge=(
            "Think of F as signal versus noise: the gap between group averages is the signal and "
            "the spread inside groups is the noise. More signal per unit of noise points to a real "
            "difference."
        ),
        standard=(
            "{label}{v_par} is the ratio of between-group to within-group mean square. Larger "
            "values indicate group means that sit farther apart relative to the spread inside "
            "groups."
        ),
        technical=(
            "{label}{v_par} follows an F distribution with df1 equal to k minus 1 and df2 equal to "
            "N minus k under the null hypothesis. It assumes independent groups, a numeric "
            "outcome, and equal within-group spread."
        ),
    ),
    "f_p": _Concept(
        eli5=(
            "This is the chance of seeing a gap this big if every team were truly the same. "
            "A tiny number makes a real difference more believable."
        ),
        eli5_alt=(
            "Imagine shuffling everyone into random teams and checking again. This number says how "
            "often random teams would look this different."
        ),
        plain=(
            "The p-value asks: if the groups were truly alike, how often would a difference this "
            "large appear? Smaller values count as stronger evidence against that idea."
        ),
        bridge=(
            "Think of this as a surprise meter. A very small reading means a gap this large would "
            "be surprising if all group averages were actually equal."
        ),
        standard=(
            "{label}{v_par} is the probability of an F statistic at least this extreme when all "
            "group means are equal. Compare it with the usual .05 threshold and report the effect "
            "size beside it."
        ),
        technical=(
            "Under the null of equal means, F follows an F distribution with k minus 1 and N minus "
            "k degrees of freedom; this is the upper-tail probability. It is not the probability "
            "that the null is true."
        ),
    ),
    "df1": _Concept(
        eli5=(
            "This counts the teams being compared, minus one. More teams put more pieces into the "
            "overall check."
        ),
        eli5_alt=(
            "Think of how many separate team scoreboards you compare. This number tracks how many "
            "free pieces that comparison uses."
        ),
        plain=(
            "The first degrees-of-freedom number reflects how many groups are compared. It equals "
            "the number of groups minus one."
        ),
        bridge=(
            "Think of df1 as the number of independent group contrasts available. More groups "
            "spend more of this budget on the comparison."
        ),
        standard=(
            "{label}{v_par} equals the number of groups minus one. It is the numerator degrees of "
            "freedom for the F test."
        ),
        technical=(
            "{label}{v_par} equals k minus 1, where k is the number of groups. It indexes the "
            "between-group mean square in the F ratio."
        ),
    ),
    "df2": _Concept(
        eli5=(
            "This counts how many scores can still move around after each team average is fixed. "
            "More scores make the check steadier."
        ),
        eli5_alt=(
            "Think of spare seats after every team gets its own row. More spare seats make the "
            "overall picture more trustworthy."
        ),
        plain=(
            "The second degrees-of-freedom number reflects the scores left after estimating each "
            "group mean. It equals the total count minus the number of groups."
        ),
        bridge=(
            "Think of df2 as the amount of within-team information left for judging noise. Larger "
            "samples make this budget bigger and the check steadier."
        ),
        standard=(
            "{label}{v_par} equals the total number of valid scores minus the number of groups. "
            "It is the denominator degrees of freedom for the F test."
        ),
        technical=(
            "{label}{v_par} equals N minus k and indexes the within-group mean square. It governs "
            "the reference F distribution and the precision of the pooled spread estimate."
        ),
    ),
    "welch_f": _Concept(
        eli5=(
            "This is the fairer overall check when teams spread out very differently. "
            "A bigger number still means the team averages look farther apart."
        ),
        eli5_alt=(
            "Think of a referee who does not assume every team is equally steady. This is that "
            "referee's overall difference score."
        ),
        plain=(
            "Welch's F is an overall comparison that does not assume every group spreads out "
            "equally. It is the safer choice when group spreads look different."
        ),
        bridge=(
            "Think of Welch's F as the overall check with unequal noise allowed. It reweights each "
            "group by its own spread and adjusts the comparison accordingly."
        ),
        standard=(
            "{label}{v_par} is Welch's heteroscedastic F for comparing several means without an "
            "equal-spread assumption. Read it with its adjusted denominator degrees of freedom."
        ),
        technical=(
            "{label}{v_par} uses group-specific weights based on sample size and sample variance, "
            "with a Welch-type denominator degrees of freedom. It is robust to unequal group "
            "spreads but still assumes independent observations."
        ),
    ),
    "welch_p": _Concept(
        eli5=(
            "This says how surprising the fairer overall gap would be if all teams were truly the "
            "same. A tiny number backs a real difference."
        ),
        eli5_alt=(
            "Think of the fairer referee's surprise meter. A small reading means the teams look "
            "different even after allowing uneven steadiness."
        ),
        plain=(
            "This p-value belongs to Welch's overall check. Small values mean the group averages "
            "would be unlikely to differ this much by chance alone."
        ),
        bridge=(
            "This is the surprise reading from the unequal-spread check. It keeps its meaning even "
            "when one group bounces around much more than another."
        ),
        standard=(
            "{label}{v_par} tests equal group means using Welch's F reference distribution. Report "
            "it beside the classic F when spreads differ."
        ),
        technical=(
            "{label}{v_par} is the upper-tail probability from the Welch F distribution with "
            "adjusted denominator degrees of freedom. It does not assume homoscedasticity."
        ),
    ),
    "welch_df2": _Concept(
        eli5=(
            "This is the fairer check's patience budget. A larger number means the comparison "
            "rests on more information."
        ),
        eli5_alt=(
            "Think of how much evidence the fairer referee gets before deciding. More evidence "
            "means a steadier call."
        ),
        plain=(
            "This is the adjusted denominator degrees of freedom for Welch's overall check. It "
            "shrinks when groups spread out very differently."
        ),
        bridge=(
            "Think of this as the effective amount of within-group information after unequal "
            "spreads are accounted for."
        ),
        standard=(
            "{label}{v_par} is Welch's adjusted denominator degrees of freedom, often fractional. "
            "Use it with Welch's F when reporting the robust overall test."
        ),
        technical=(
            "{label}{v_par} is computed from the group weights and usually lies between the "
            "smallest group count minus one and the total count minus the number of groups."
        ),
    ),
    "eta_sq": _Concept(
        eli5=(
            "Think of sharing a pizza: this is the slice of all score differences linked to team "
            "membership. A bigger slice means teams explain more."
        ),
        eli5_alt=(
            "Imagine coloring every score difference by team. This is the share of the coloring "
            "that comes from being on a particular team."
        ),
        plain=(
            "Eta squared is the share of total score variation explained by group membership. It "
            "runs from zero to one, and larger values mean a stronger separation."
        ),
        bridge=(
            "Think of eta squared as how much of the overall score spread would disappear if every "
            "team had the same average. The remaining part is spread inside teams."
        ),
        standard=(
            "{label}{v_par} is the proportion of total sum of squares accounted for by group "
            "membership. It is a descriptive effect size and tends to look rosier in small samples."
        ),
        technical=(
            "{label}{v_par} equals between-group sum of squares divided by total sum "
            "of squares. It is upward biased, so omega squared is usually preferred for reporting."
        ),
    ),
    "omega_sq": _Concept(
        eli5=(
            "This is a more cautious slice of the score differences linked to team membership. It "
            "penalizes extra teams, so it rarely looks too rosy."
        ),
        eli5_alt=(
            "Think of a fair-share estimate that subtracts a little for lucky team "
            "splits. It gives a humbler share than the simple version."
        ),
        plain=(
            "Omega squared estimates the share of score variation tied to group membership "
            "with a correction for sample size. It is usually smaller and less flattering than "
            "eta squared."
        ),
        bridge=(
            "Think of omega squared as the population-minded version of the share explained. It "
            "subtracts the part that would appear even when groups truly do not differ."
        ),
        standard=(
            "{label}{v_par} is an adjusted effect size for group membership. It can dip below zero "
            "when the observed difference is weaker than chance would produce."
        ),
        technical=(
            "{label}{v_par} subtracts the expected within-group contribution from the "
            "between-group sum of squares before dividing by total variation plus the "
            "within-group mean square."
        ),
    ),
    "mean": _Concept(
        eli5=(
            "If this team shared its score points equally, each member would get this amount. "
            "It shows the team's typical level."
        ),
        eli5_alt=(
            "Picture pouring all of this team's scores into one pot and sharing them evenly. This "
            "is each member's share."
        ),
        plain=(
            "The mean adds this group's scores and divides by how many there are. It is the "
            "group's typical level."
        ),
        bridge=(
            "Think of the mean as the balance point of this team's scores. Very high or low scores "
            "can pull it away from the middle."
        ),
        standard=(
            "{label}{v_par} is the arithmetic mean of the valid scores in this group. Compare it "
            "with the group median when the scores look skewed."
        ),
        technical=(
            "{label}{v_par} is the group sum divided by its valid count. It is sensitive to "
            "extreme values and anchors the between-group part of the F ratio."
        ),
    ),
    "sd": _Concept(
        eli5=(
            "This shows how widely this team's scores bounce around its usual level. A bigger "
            "number means wilder ups and downs."
        ),
        eli5_alt=(
            "Imagine how far darts land from the bullseye for this team. A bigger number means a "
            "wider scatter."
        ),
        plain=(
            "The standard deviation says how far scores typically sit from the group average. "
            "Larger values mean the group is less steady."
        ),
        bridge=(
            "Think of the standard deviation as the typical miss distance inside this team. It is "
            "the noise part that the overall check compares against differences between teams."
        ),
        standard=(
            "{label}{v_par} is the sample standard deviation within this group. Unequal group "
            "values are what motivate Welch's overall check."
        ),
        technical=(
            "{label}{v_par} is the sample standard deviation using n minus one in the denominator. "
            "Its square feeds the within-group mean square and Levene's spread check."
        ),
    ),
    "n": _Concept(
        eli5=(
            "This counts how many scores are in this team. More scores make this team's summary "
            "more trustworthy."
        ),
        eli5_alt=(
            "Think of counting players on this team. The count says how much evidence this team "
            "adds to the whole comparison."
        ),
        plain=(
            "N is the number of valid scores in this group after blanks and unreadable entries are "
            "skipped."
        ),
        bridge=(
            "Think of N as this team's contribution to the check. Small groups make their averages "
            "and spreads shakier."
        ),
        standard=(
            "{label}{v_par} counts the valid numeric observations in this group. Every group needs "
            "at least two valid scores."
        ),
        technical=(
            "{label}{v_par} is the group count after listwise deletion of missing outcome or "
            "grouping values. It sets the group weight in Welch's F and the within-group df."
        ),
    ),
    "tukey_p": _Concept(
        eli5=(
            "This compares two teams after the overall check. A small number means their averages "
            "differ more than a lucky split would explain."
        ),
        eli5_alt=(
            "Think of checking every pair of teams while keeping the whole family of pairs in "
            "mind. This is that pair's surprise reading."
        ),
        plain=(
            "Tukey's check compares each pair of groups while controlling the chance of false "
            "alarms across all pairs. Smaller p-values mark clearer pair differences."
        ),
        bridge=(
            "Think of Tukey as a careful referee who watches every pair at once. The p-value is "
            "adjusted for how many pairs are being judged."
        ),
        standard=(
            "{label}{v_par} is a Tukey HSD adjusted p-value for this pair, using the pooled "
            "within-group spread and the studentized range distribution."
        ),
        technical=(
            "{label}{v_par} compares the pair mean difference with the pooled standard error and "
            "converts the studentized range statistic to an adjusted p-value across all pairs."
        ),
    ),
    "games_howell_p": _Concept(
        eli5=(
            "This compares two teams without assuming they are equally steady. A small number "
            "means the pair still looks clearly different."
        ),
        eli5_alt=(
            "Think of a pair check that lets each team keep its own wobbliness. This is the "
            "surprise reading for that pair."
        ),
        plain=(
            "Games-Howell compares each pair while allowing different spreads and group sizes. "
            "Smaller p-values indicate a clearer pair difference."
        ),
        bridge=(
            "Think of Games-Howell as the pairwise referee for uneven teams. It uses each pair's "
            "own uncertainty instead of one shared estimate."
        ),
        standard=(
            "{label}{v_par} is a Games-Howell adjusted p-value for this pair, with a Welch-type "
            "standard error and denominator degrees of freedom."
        ),
        technical=(
            "{label}{v_par} uses each pair's separate variances and a Satterthwaite-style df, then "
            "applies the studentized range adjustment for all pairwise comparisons."
        ),
    ),
    "levene": _Concept(
        eli5=(
            "This checks whether every team spreads out about equally. A small number means some "
            "teams are much wobblier than others."
        ),
        eli5_alt=(
            "Think of comparing how far each team's darts scatter. This number is small when the "
            "scatters clearly differ."
        ),
        plain=(
            "Levene's test checks whether the groups share a similar spread. A small p-value "
            "suggests their spreads differ enough to prefer Welch's overall check."
        ),
        bridge=(
            "Think of Levene's test as checking the noise level in each team. If the noise levels "
            "disagree, the fairer overall check is the wiser summary."
        ),
        standard=(
            "{label}{v_par} tests equal group spreads around the mean. When it falls below .05, "
            "report Welch's F beside the classic F."
        ),
        technical=(
            "{label}{v_par} is the classic Levene statistic using absolute deviations from each "
            "group mean. A significant result violates homoscedasticity and favors Welch's ANOVA."
        ),
    ),
    "shapiro": _Concept(
        eli5=(
            "This checks whether the scores make a smooth hill shape. A small number hints the "
            "shape is lopsided or has odd bumps."
        ),
        eli5_alt=(
            "Think of stacking scores into a pile. This number is small when the pile leans to one "
            "side instead of forming a neat hill."
        ),
        plain=(
            "Shapiro-Wilk checks whether the leftover score pattern looks like a normal bell "
            "shape. A small p-value suggests a departure worth mentioning."
        ),
        bridge=(
            "Think of this as a shape check on the scores after group averages are removed. A low "
            "reading means the tidy bell picture is not a great fit."
        ),
        standard=(
            "{label}{v_par} tests normality of the pooled within-group pattern, with per-group "
            "checks when each group has enough scores."
        ),
        technical=(
            "{label}{v_par} applies Shapiro-Wilk to pooled group-centered values and to each group "
            "with three to five thousand observations. It is sensitive in large samples."
        ),
    ),
    "boxplot": _Concept(
        eli5=(
            "This picture shows each team's middle, how far scores spread, and any unusual scores."
        ),
        eli5_alt=(
            "Think of one little scorecard per team showing its middle and its wobble."
        ),
        plain=(
            "The boxplot shows each group's middle half, its typical range, and any points far "
            "outside the rest."
        ),
        bridge=(
            "Think of the box as the middle half of each team and the whiskers as its usual reach. "
            "Dots beyond the whiskers are unusual scores."
        ),
        standard=(
            "The boxplot summarizes each group with quartiles, whiskers at 1.5 IQR, and flagged "
            "outliers. Overlap between boxes previews how separated the groups are."
        ),
        technical=(
            "Boxes mark the 25th to 75th percentiles, lines mark medians, diamonds mark means, and "
            "whiskers extend to the most extreme values inside 1.5 IQR fences."
        ),
    ),
    "boxplot_median": _Concept(
        eli5=(
            "The thick line marks this team's middle score. Half the scores sit above it and half "
            "below."
        ),
        eli5_alt=(
            "Think of lining up this team's scores and pointing at the one in the middle. This "
            "line marks that spot."
        ),
        plain=(
            "The line inside the box is the group median, the middle score when values are sorted."
        ),
        bridge=(
            "The thick line is the halfway score. If it sits off-center inside the box, the team's "
            "scores bunch up more on one side."
        ),
        standard=(
            "The line inside the box marks the group median. Its position relative to the box "
            "center signals skew within the middle half."
        ),
        technical=(
            "The center line is the sample median. Its offset from the box center and gap to the "
            "mean marker indicate skew and outlier pull."
        ),
    ),
    "option_fisher": _Concept(
        eli5=(
            "This switch shows the classic overall check. It assumes every team spreads out about "
            "equally."
        ),
        eli5_alt=(
            "Think of the standard referee for comparing several teams. This switch brings that "
            "referee onto the field."
        ),
        plain=(
            "Fisher's F is the classic One-Way ANOVA test. It assumes similar spread in every "
            "group."
        ),
        bridge=(
            "This switch adds the classic F row, which compares between-team and within-team "
            "spread under an equal-spread assumption."
        ),
        standard=(
            "Fisher's F tests equal group means under homoscedasticity. Report it with its "
            "numerator and denominator degrees of freedom."
        ),
        technical=(
            "Fisher's F is the between-group mean square divided by the within-group mean square, "
            "referenced to an F distribution with k minus 1 and N minus k df."
        ),
    ),
    "option_welch": _Concept(
        eli5=(
            "This switch shows a fairer overall check when teams spread out very differently."
        ),
        eli5_alt=(
            "Think of a referee who lets each team keep its own wobbliness. This switch brings "
            "that referee in."
        ),
        plain=(
            "Welch's F is the overall check that does not assume equal group spreads. It is a "
            "safer companion when Levene's test is low."
        ),
        bridge=(
            "This switch adds a robust overall row that reweights each group by its own spread and "
            "sample size."
        ),
        standard=(
            "Welch's F tests equal means with group-specific weights and an adjusted denominator "
            "df. Prefer it when spreads or group sizes differ."
        ),
        technical=(
            "Welch's ANOVA replaces the pooled within-group mean square with weighted group means, "
            "then calibrates the denominator df with a Welch-type approximation."
        ),
    ),
    "option_effect_size": _Concept(
        eli5=(
            "This switch adds a share-of-differences number so you can judge practical size, not "
            "just whether a gap is surprising."
        ),
        eli5_alt=(
            "Think of showing how big the team effect is on a zero-to-one scale. This switch adds "
            "that share."
        ),
        plain=(
            "Effect sizes such as eta squared and omega squared show how much score variation goes "
            "with group membership."
        ),
        bridge=(
            "This switch adds a practical share measure beside the significance check. It answers "
            "how large the group separation looks, not only how surprising."
        ),
        standard=(
            "Eta squared and omega squared quantify the share of total variation associated with "
            "group membership. Omega squared corrects eta squared's upward bias."
        ),
        technical=(
            "Eta squared is the between-group sum of squares over total sum of squares; omega "
            "squared subtracts the expected within-group contribution before dividing by total "
            "variation plus the within-group mean square."
        ),
    ),
    "option_tukey": _Concept(
        eli5=(
            "This adds careful pair-by-pair checks that keep the whole family of pairs in mind."
        ),
        eli5_alt=(
            "Think of comparing every pair of teams while a referee watches all the pairs at once."
        ),
        plain=(
            "Tukey's HSD compares each pair after the overall check while controlling false alarms "
            "across all pairs."
        ),
        bridge=(
            "This switch adds adjusted pairwise checks that use one shared within-group spread and "
            "account for every comparison being made."
        ),
        standard=(
            "Tukey HSD provides adjusted p-values for all pairwise mean differences using the "
            "studentized range distribution."
        ),
        technical=(
            "Tukey HSD compares each mean difference with the pooled standard error and references "
            "the studentized range statistic with k groups and N minus k df."
        ),
    ),
    "option_games_howell": _Concept(
        eli5=(
            "This adds pair-by-pair checks that do not assume every team is equally steady."
        ),
        eli5_alt=(
            "Think of pair checks where each team keeps its own wobbliness. This switch adds them."
        ),
        plain=(
            "Games-Howell compares each pair while allowing unequal spreads and unequal group "
            "sizes."
        ),
        bridge=(
            "This switch adds pairwise checks built from each pair's own uncertainty instead of a "
            "single shared spread."
        ),
        standard=(
            "Games-Howell provides adjusted pairwise p-values with a Welch-type standard error and "
            "per-pair denominator df."
        ),
        technical=(
            "Games-Howell combines each pair's separate variances with a Satterthwaite-style df "
            "and a studentized range adjustment across all pairs."
        ),
    ),
    "option_levene": _Concept(
        eli5=("This adds a check that every team spreads out about equally."),
        eli5_alt=("Think of checking whether every team's darts scatter by the same amount."),
        plain=(
            "Levene's test checks whether the groups share a similar spread before trusting the "
            "classic F."
        ),
        bridge=(
            "This switch adds a noise-level check. When the teams disagree, the robust overall row "
            "is the safer summary."
        ),
        standard=(
            "Levene's test evaluates equality of group variances around the mean. A low p-value "
            "supports reporting Welch's F."
        ),
        technical=(
            "Levene's statistic is an ANOVA on absolute deviations from group means, robust to "
            "non-normality but sensitive to unequal spreads."
        ),
    ),
    "option_shapiro_wilk": _Concept(
        eli5=("This adds a check that the scores make a smooth hill shape."),
        eli5_alt=("Think of checking whether the score pile looks like a neat hill."),
        plain=(
            "Shapiro-Wilk checks whether the scores look normally shaped, pooled and within each "
            "group when counts allow."
        ),
        bridge=(
            "This switch adds a shape check on the leftover score pattern so you know whether the "
            "bell picture fits."
        ),
        standard=(
            "Shapiro-Wilk tests normality of the pooled within-group values and of each group with "
            "three to five thousand observations."
        ),
        technical=(
            "Shapiro-Wilk evaluates the correlation between sorted values and normal scores; it "
            "has high power in large samples, so pair it with plots."
        ),
    ),
    "option_boxplot": _Concept(
        eli5=("This adds a picture of each team's middle and spread."),
        eli5_alt=("Think of one small scorecard per team showing its middle and wobble."),
        plain=(
            "The boxplot shows each group's middle half, typical reach, and unusual scores."
        ),
        bridge=(
            "This switch adds a visual preview of overlap between teams before reading the formal "
            "check."
        ),
        standard=(
            "The boxplot displays quartiles, medians, means, 1.5 IQR whiskers, and flagged "
            "outliers per group."
        ),
        technical=(
            "Boxes span the interquartile range, whiskers stop at the most extreme values inside "
            "1.5 IQR fences, and points beyond them are outliers."
        ),
    ),
    "kruskal_h": _concept(
        "Sort scores into ribbons; bigger H means groups tend to rank differently.",
        "Kruskal-Wallis H compares group rank patterns without assuming bell-shaped scores.",
        "{label}{v_par} is tie-corrected H, compared with chi-square on k minus 1 df.",
        "{label}{v_par} is tie-corrected H; under the null it is asymptotically chi-square "
        "with k minus 1 df.",
    ),
    "kruskal_df": _concept(
        "This counts the groups, minus one.",
        "Kruskal-Wallis degrees of freedom equal the number of groups minus one.",
        "{label}{v_par} equals k minus 1 for the chi-square reference distribution.",
        "{label}{v_par} equals k minus 1 for the asymptotic chi-square reference.",
    ),
    "kruskal_p": _concept(
        "A small value means these rank differences are unusual if groups are alike.",
        "The upper-tail chi-square probability for H; small values are evidence against "
        "identical group distributions.",
        "{label}{v_par} is the upper-tail chi-square probability for H on k minus 1 df.",
        "{label}{v_par} is the asymptotic chi-square probability for tie-corrected H.",
    ),
    "kruskal_epsilon_sq": _concept(
        "This estimates how much group labels matter to score ordering.",
        "Epsilon squared is a rank-based effect size computed from Kruskal-Wallis H.",
        "{label}{v_par} is max(0, (H - k + 1)/(N - k)).",
        "{label}{v_par} is the non-negative estimate (H - k + 1)/(N - k).",
    ),
    "dscf_p": _concept(
        "This compares two groups after adjusting for all pair checks.",
        "DSCF's adjusted p-value tests whether two groups differ in their score patterns.",
        "Dwass-Steel-Critchlow-Fligner {label}{v_par} is adjusted across pairs.",
        "{label}{v_par} uses the tie-corrected pair rank-sum statistic and studentized range.",
    ),
    "option_kruskal": _concept(
        "This adds a score-order check without assuming a bell shape.",
        "Kruskal-Wallis compares group ranks without assuming normality.",
        "Enable this for tie-corrected H with k minus 1 degrees of freedom.",
        "Kruskal-Wallis tests identical group distributions using tie-corrected ranks.",
    ),
    "option_dscf": _concept(
        "This adds careful pair-by-pair rank checks.",
        "Dwass-Steel-Critchlow-Fligner provides adjusted pairwise rank comparisons.",
        "DSCF adds pairwise rank-sum statistics and adjusted p-values.",
        "DSCF uses tie-adjusted rank sums and the studentized range across pairs.",
    ),
    "dependent": _Concept(
        eli5=("Pick the score you want to compare across teams. It needs to be a number column."),
        eli5_alt=("Think of choosing which scoreboard to read before comparing teams."),
        plain=(
            "The dependent variable is the numeric outcome whose group averages are compared."
        ),
        bridge=(
            "Choose the measured outcome; each group's average on this column becomes one point in "
            "the overall comparison."
        ),
        standard=(
            "The dependent variable must be numeric and not marked nominal. Its group means form "
            "the between-group signal."
        ),
        technical=(
            "The outcome enters the model as a continuous response; group membership is the sole "
            "fixed factor in this One-Way ANOVA."
        ),
    ),
    "grouping": _Concept(
        eli5=("Pick the column that labels the teams. Each label becomes one group."),
        eli5_alt=("Think of choosing the team names column so scores can be sorted into teams."),
        plain=(
            "The grouping variable defines the groups. It needs at least two non-empty levels and "
            "at most twenty."
        ),
        bridge=(
            "Choose the label column; each distinct label becomes a group whose average is "
            "compared with the others."
        ),
        standard=(
            "The grouping factor defines k levels. Blank or missing labels are dropped before the "
            "analysis."
        ),
        technical=(
            "The factor is treated as categorical with k levels; numeric-looking labels are "
            "canonicalized so 1, 1.0, and 01 belong to one group."
        ),
    ),
}

_GENERIC = _Concept(
    eli5=(
        "This spot is part of your team comparison. Change a switch on the left and it updates "
        "right away."
    ),
    eli5_alt=(
        "Think of this as a signpost on the scoreboard for comparing teams. It refreshes whenever "
        "you change a setting."
    ),
    plain=(
        "{label} belongs to the One-Way ANOVA of {var} across {grp}. Changing a control updates it "
        "immediately."
    ),
    bridge=(
        "Think of {label} as one part of the comparison sheet for {var} by {grp}. It helps you "
        "read the overall difference."
    ),
    standard=(
        "{label} belongs to {parent}, comparing the mean of {var} across the levels of {grp} "
        "({n_used} valid observations)."
    ),
    technical=(
        "{label} belongs to {parent} for a One-Way ANOVA of {var} by {grp}; the model uses k minus "
        "1 and N minus k degrees of freedom and never sends raw rows off this machine."
    ),
)

_FIXED_KEYS = {
    "anova.results.fisher.f": "f",
    "anova.results.fisher.p": "f_p",
    "anova.results.fisher.df1": "df1",
    "anova.results.fisher.df2": "df2",
    "anova.results.welch.f": "welch_f",
    "anova.results.welch.df1": "df1",
    "anova.results.welch.p": "welch_p",
    "anova.results.welch.df2": "welch_df2",
    "anova.results.eta_sq": "eta_sq",
    "anova.results.omega_sq": "omega_sq",
    "anova.results.kruskal.h": "kruskal_h",
    "anova.results.kruskal.df": "kruskal_df",
    "anova.results.kruskal.p": "kruskal_p",
    "anova.results.kruskal.epsilon_sq": "kruskal_epsilon_sq",
    "anova.assumptions.levene": "levene",
    "anova.assumptions.shapiro": "shapiro",
    "anova.assumptions.shapiro.badge": "shapiro",
    "anova.assumptions.shapiro.group": "shapiro",
    "anova.plot.boxplot": "boxplot",
    "anova.plot.boxplot.median": "boxplot_median",
    "anova.control.dependent": "dependent",
    "anova.control.grouping": "grouping",
    "anova.descriptives.mean": "mean",
    "anova.descriptives.sd": "sd",
    "anova.descriptives.n": "n",
    "anova.posthoc.tukey.p": "tukey_p",
    "anova.posthoc.games_howell.p": "games_howell_p",
    "anova.posthoc.dscf.p": "dscf_p",
}

_OPTION_KEYS = {
    "fisher",
    "welch",
    "kruskal",
    "effect_size",
    "tukey",
    "games_howell",
    "dscf",
    "levene",
    "shapiro_wilk",
    "boxplot",
}

_P_VALUE_KEYS = {
    "f_p",
    "welch_p",
    "kruskal_p",
    "tukey_p",
    "games_howell_p",
    "dscf_p",
    "levene",
    "shapiro",
}


def _fmt_value(value: str | int | float | bool | None, *, is_p_value: bool = False) -> str | None:
    if value is None or isinstance(value, bool) or isinstance(value, str):
        return None
    if is_p_value and 0.0 < value < 0.001:
        return "less than 0.001"
    if 0.0 < abs(value) < 0.0001:
        return f"{value:.2e}"
    if abs(value) < 0.001:
        return f"{value:.4f}"
    if abs(value) < 0.1:
        return f"{value:.3f}"
    return f"{value:.2f}"


def _resolve_key(target_id: str) -> str | None:
    if target_id in _FIXED_KEYS:
        return _FIXED_KEYS[target_id]
    parts = target_id.split(".")
    if len(parts) == 3 and parts[0] == "anova" and parts[1] == "option":
        return f"option_{parts[2]}" if parts[2] in _OPTION_KEYS else None
    return None


def _groups_phrase(payload: ExplainContextPayload) -> str:
    analysis = payload.analysis
    assert analysis is not None
    return ", ".join(
        f"{group.name} averages {group.mean:.2f} with n {group.n}" for group in analysis.groups
    )


def build_anova_fallback(payload: ExplainContextPayload, depth: ExplanationDepth) -> str:
    analysis = payload.analysis
    assert analysis is not None
    key = _resolve_key(payload.target.id)
    concept = _CONCEPTS.get(key, _GENERIC) if key is not None else _GENERIC
    is_p_value = key in _P_VALUE_KEYS
    value = _fmt_value(payload.target.value, is_p_value=is_p_value)
    diag = payload.diagnostics
    res = payload.results_summary

    if depth == ExplanationDepth.ELI5:
        template = concept.eli5_alt if payload.revision_step % 2 == 1 else concept.eli5
    elif depth == ExplanationDepth.PLAIN:
        template = concept.plain
    elif depth == ExplanationDepth.BRIDGE:
        template = concept.bridge
    elif depth == ExplanationDepth.TECHNICAL:
        template = concept.technical
    else:
        template = concept.standard

    context = {
        "label": payload.target.label,
        "var": analysis.dependent_var,
        "grp": analysis.grouping_var or "the grouping variable",
        "parent": payload.target.parent_component,
        "n_used": analysis.n_used,
        "value": value or "not available",
        "v_par": f" (here {value})" if value is not None else "",
        "groups": _groups_phrase(payload),
        "levene_p": _fmt_value(diag.levene_p if diag else None, is_p_value=True) or "not computed",
        "shapiro_p": _fmt_value(diag.shapiro_p_min if diag else None, is_p_value=True)
        or "not computed",
        "f": _fmt_value(res.anova_f if res else None) or "not computed",
        "p": _fmt_value(res.anova_p if res else None, is_p_value=True) or "not computed",
        "welch_f": _fmt_value(res.welch_anova_f if res else None) or "not computed",
        "welch_p": _fmt_value(res.welch_anova_p if res else None, is_p_value=True)
        or "not computed",
        "kruskal_h": _fmt_value(res.kruskal_h if res else None) or "not computed",
        "kruskal_df": _fmt_value(res.kruskal_df if res else None) or "not computed",
        "kruskal_p": _fmt_value(res.kruskal_p if res else None, is_p_value=True)
        or "not computed",
        "kruskal_eps": _fmt_value(res.kruskal_epsilon_sq if res else None) or "not computed",
        "eta": _fmt_value(res.eta_sq if res else None) or "not computed",
        "omega": _fmt_value(res.omega_sq if res else None) or "not computed",
    }
    text = template.format(**context)

    normal_bad = diag is not None and diag.normality_violated is True
    uneven = diag is not None and diag.equal_variance_violated is True
    if normal_bad and key in {"f", "f_p", "df1", "df2", "levene", "shapiro", "shapiro_badge"}:
        if depth == ExplanationDepth.ELI5:
            text = f"{text} The scores do not form a neat hill, so trust the ordering check."
        elif depth in {ExplanationDepth.PLAIN, ExplanationDepth.BRIDGE}:
            text = (
                f"{text} The scores depart from a bell shape, so Kruskal-Wallis is the safer "
                "overall check."
            )
        else:
            text = (
                f"{text} Shapiro-Wilk p equals {context['shapiro_p']}, so Kruskal-Wallis "
                f"H = {context['kruskal_h']} (p = {context['kruskal_p']}) is the "
                "safer overall test."
            )
    elif uneven and key in {"f", "f_p", "levene"}:
        if depth == ExplanationDepth.ELI5:
            text = f"{text} Trust the fairer overall check."
        elif depth in {ExplanationDepth.PLAIN, ExplanationDepth.BRIDGE}:
            text = f"{text} The spreads differ, so Welch's overall check is the safer summary."
        else:
            text = (
                f"{text} Levene's p equals {context['levene_p']}, so Welch's F "
                f"(p equals {context['welch_p']}) is the safer overall test."
            )
    return text
