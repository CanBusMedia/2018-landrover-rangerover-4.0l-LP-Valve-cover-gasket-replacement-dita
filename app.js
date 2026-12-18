async function loadDitaProcedure() {
  const root = document.getElementById("manual-root");

  try {
    const response = await fetch("procedure.dita");
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} — Could not find procedure.dita`);
    }

    const xmlText = await response.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(xmlText, "application/xml");

    // Check for XML syntax errors
    const parseError = xml.querySelector("parsererror");
    if (parseError) {
      throw new Error("XML Parsing Error: " + parseError.textContent);
    }

    // 1. Header (<title> and <shortdesc>)
    const title = xml.querySelector("task > title")?.textContent || "";
    const shortdesc = xml.querySelector("shortdesc")?.textContent || "";
    const titleImage = xml.querySelector("taskbody > context > image");
    const titleImageUrl = titleImage
      ? new URL(titleImage.getAttribute("href"), window.location.href).href
      : "";
    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    })[character]);

    let html = `
      <header class="doc-header">
        <div class="doc-header-copy">
          <span class="badge">Land Rover Range Rover • Cylinder Head Cover Gaskets - 4.0L v8</span>
          <h1>${escapeHtml(title)}</h1>
          <p class="shortdesc">${escapeHtml(shortdesc)}</p>
        </div>
        ${titleImageUrl ? `<div class="doc-header-image-wrap"><img class="doc-header-image" src="${escapeHtml(titleImageUrl)}" alt="Cylinder head covers" /></div>` : ""}
      </header>
    `;

    // Helper to recursively convert nested DITA tags into HTML
    function renderNodes(parent, topicHref = "procedure.dita", renderLinks = true) {
      let out = "";
      parent.childNodes.forEach((node) => {
        if (node.nodeType === Node.TEXT_NODE) {
          const text = escapeHtml(node.textContent);
          if (/\bhot\b/i.test(node.textContent)) {
            out += `<span class="hot-text">${text}</span>`;
          } else if (/personal protective equipment\s*\(PPE\)/i.test(node.textContent)) {
            out += `<span class="ppe-text">${text}</span>`;
          } else {
            out += text;
          }
        } else if (node.nodeType === Node.ELEMENT_NODE) {
          const tag = node.tagName.toLowerCase();
          if (tag === "p") {
            out += `<p>${renderNodes(node, topicHref, renderLinks)}</p>`;
          } else if (tag === "b") {
            out += `<strong>${renderNodes(node, topicHref, renderLinks)}</strong>`;
          } else if (tag === "ul") {
            out += `<ul>${renderNodes(node, topicHref, renderLinks)}</ul>`;
          } else if (tag === "ol") {
            out += `<ol>${renderNodes(node, topicHref, renderLinks)}</ol>`;
          } else if (tag === "li") {
            out += `<li>${renderNodes(node, topicHref, renderLinks)}</li>`;
          } else if (tag === "ph") {
            const outputclass = node.getAttribute("outputclass");
            if (outputclass === "part-number" || outputclass === "part-quantity") {
              out += `<span class="${outputclass}">${renderNodes(node, topicHref, renderLinks)}</span>`;
            } else {
              out += renderNodes(node, topicHref, renderLinks);
            }
          } else if (tag === "image") {
            if (node.parentElement?.tagName.toLowerCase() === "context") {
              return;
            }
            const src = node.getAttribute("href");
            const imageUrl = new URL(src, new URL(topicHref, window.location.href)).href;
            const alt = node.querySelector("alt")?.textContent || node.getAttribute("alt") || "Service diagram";
            const hasVideo = /(?:^|\/)vehicleOnLift\.jpg$/i.test(src);
            out += `
              <figure class="step-media${hasVideo ? " step-media-video" : ""}">
                <img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(alt)}" loading="lazy" />
                ${hasVideo ? `<button class="video-open-button" type="button" data-video-src="assets/mp4/landRoverProject.mp4" aria-label="Play vehicle lift video">+</button>` : ""}
              </figure>`;
          } else if (tag === "xref") {
            const href = node.getAttribute("href");
            if (renderLinks) {
              out += `<a href="#${escapeHtml(href)}" class="dita-xref" data-topic-href="${escapeHtml(href)}">${renderNodes(node, topicHref, renderLinks)}</a>`;
            } else {
              out += renderNodes(node, topicHref, renderLinks);
            }
          } else if (tag === "note") {
            const type = node.getAttribute("type") || "note";
            out += `<div class="callout callout-${escapeHtml(type)}"><span class="callout-label">${escapeHtml(type.toUpperCase())}</span>${renderNodes(node, topicHref, renderLinks)}</div>`;
          } else {
            out += renderNodes(node, topicHref, renderLinks);
          }
        }
      });
      return out;
    }

    function renderLinkedTask(taskXml, topicHref) {
      const taskbody = taskXml.querySelector("taskbody");
      if (!taskbody) {
        throw new Error("The linked DITA task has no taskbody.");
      }

      const taskTitle = taskXml.querySelector("task > title")?.textContent || "";
      const taskShortdesc = taskXml.querySelector("shortdesc");
      let overview = `<div class="linked-task-content"><h4>${escapeHtml(taskTitle)}</h4>`;

      if (taskShortdesc) {
        overview += `<p class="linked-task-shortdesc">${renderNodes(taskShortdesc, topicHref)}</p>`;
      }

      const sections = [["prereq", "Prerequisites"], ["context", "Context"]];
      sections.forEach(([tag, heading]) => {
        const section = taskbody.querySelector(`:scope > ${tag}`);
        if (section) {
          overview += `<section class="linked-task-section"><h5>${heading}</h5>${renderNodes(section, topicHref)}</section>`;
        }
      });
      overview += `</div>`;

      const taskSteps = taskbody.querySelectorAll(":scope > steps > step");
      let stepContent = "";
      if (taskSteps.length) {
        stepContent += `<section class="linked-task-section"><h5>Steps</h5><div class="linked-task-steps">`;
        taskSteps.forEach((taskStep, index) => {
          const command = taskStep.querySelector(":scope > cmd");
          const info = taskStep.querySelector(":scope > info");
          stepContent += `
            <details class="linked-step-card">
              <summary class="linked-step-header">
                <span class="linked-step-num">Step ${index + 1}</span>
                <span class="linked-task-command">${command ? renderNodes(command, topicHref) : "View step details"}</span>
              </summary>
              ${info ? `<div class="linked-step-content">${renderNodes(info, topicHref)}</div>` : ""}
            </details>`;
        });
        stepContent += `</div></section>`;
      }

      const result = taskbody.querySelector(":scope > result");
      if (result) {
        stepContent += `<section class="linked-task-section"><h5>Expected result</h5>${renderNodes(result, topicHref)}</section>`;
      }

      return { overview, stepContent };
    }

    async function loadLinkedTask(details) {
      if (details.dataset.topicLoaded === "true" || details.dataset.topicLoading === "true") {
        return;
      }

      const panel = details.querySelector(".linked-task-panel");
      details.dataset.topicLoading = "true";
      panel.classList.remove("error");
      panel.textContent = "Loading linked procedure...";

      try {
        const response = await fetch(details.dataset.topicHref);
        if (!response.ok) {
          throw new Error(`HTTP ${response.status} — Could not load the linked DITA task`);
        }

        const taskText = await response.text();
        const taskXml = parser.parseFromString(taskText, "application/xml");
        const parseError = taskXml.querySelector("parsererror");
        if (parseError) {
          throw new Error("XML Parsing Error: " + parseError.textContent);
        }

        const linkedTask = renderLinkedTask(taskXml, details.dataset.topicHref);
        if (details.dataset.showLinkedSteps === "true") {
          panel.innerHTML = linkedTask.overview;
          const followup = details.nextElementSibling;
          followup.innerHTML = linkedTask.stepContent;
          followup.hidden = !linkedTask.stepContent;
        } else {
          panel.innerHTML = `${linkedTask.overview}${linkedTask.stepContent}`;
        }
        details.dataset.topicLoaded = "true";
      } catch (err) {
        panel.classList.add("error");
        panel.textContent = `Unable to load the linked procedure: ${err.message}`;
        if (details.dataset.showLinkedSteps === "true") {
          const followup = details.nextElementSibling;
          followup.classList.add("error");
          followup.textContent = `Unable to load the linked procedure: ${err.message}`;
          followup.hidden = false;
        }
      } finally {
        delete details.dataset.topicLoading;
      }
    }

    // 2. Prerequisites & Context
    const prereq = xml.querySelector("prereq");
    if (prereq) {
      html += `<section class="card prereq-card"><h2>Prerequisites &amp; Special Tools</h2>${renderNodes(prereq)}</section>`;
    }

    const context = xml.querySelector("context");
    if (context) {
      html += `<section class="card context-card"><h2>Tips!</h2>${renderNodes(context)}</section>`;
    }

    // 3. Steps & Substeps
    const steps = xml.querySelectorAll("steps > step");
    html += `<section class="steps-section"><h2>Service Procedure</h2>`;
    steps.forEach((step, idx) => {
      const cmd = step.querySelector(":scope > cmd");
      const info = step.querySelector(":scope > info");
      const substeps = step.querySelectorAll(":scope > substeps > substep");
      const topicHref = step.querySelector(":scope xref")?.getAttribute("href");
      const showLinkedStepsBelow = Boolean(cmd?.querySelector(":scope > xref"));

      let subHtml = "";
      if (substeps.length) {
        subHtml += `<ol class="substeps-list" type="a">`;
        substeps.forEach((sub) => {
          const subCmd = sub.querySelector(":scope > cmd");
          const subInfo = sub.querySelector(":scope > info");
          subHtml += `
            <li class="substep-item">
              <div class="cmd">${subCmd ? renderNodes(subCmd) : ""}</div>
              ${subInfo ? `<div class="info">${renderNodes(subInfo)}</div>` : ""}
            </li>`;
        });
        subHtml += `</ol>`;
      }

      html += `
        <details class="step-card"${topicHref ? ` data-topic-href="${topicHref}"${showLinkedStepsBelow ? ` data-show-linked-steps="true"` : ""}` : ""}>
          <summary class="step-header">
            <span class="step-num">Step ${idx + 1}</span>
            <h3 class="cmd">${cmd ? renderNodes(cmd, "procedure.dita", false) : ""}</h3>
          </summary>
          <div class="step-content">
            ${info ? `<div class="info">${renderNodes(info)}</div>` : ""}
            ${subHtml}
            ${topicHref ? `<div class="linked-task-panel" aria-live="polite">Expand this step to load the linked procedure.</div>` : ""}
          </div>
        </details>
        ${showLinkedStepsBelow ? `<div class="linked-task-followup" hidden></div>` : ""}
      `;
    });
    html += `</section>`;

    // 4. Result
    const result = xml.querySelector("result");
    if (result) {
      html += `<section class="card result-card"><h2>Post-Service Verification</h2>${renderNodes(result)}</section>`;
    }

    const taskSections = xml.querySelectorAll("taskbody > section");
    taskSections.forEach((section) => {
      const sectionTitle = section.querySelector(":scope > title");
      const sectionContent = Array.from(section.childNodes)
        .filter((node) => node !== sectionTitle)
        .map((node) => node.nodeType === Node.TEXT_NODE ? escapeHtml(node.textContent) : renderNodes(node))
        .join("");
      html += `
        <details class="step-card dita-section-card">
          <summary class="step-header">
            <span class="step-num">Section</span>
            <h3 class="cmd">${escapeHtml(sectionTitle?.textContent || "")}</h3>
          </summary>
          <div class="step-content">${sectionContent}</div>
        </details>`;
    });

    root.innerHTML = html;

    const videoModal = document.getElementById("video-modal");
    const videoPlayer = document.getElementById("vehicle-lift-video");
    const videoStatus = document.getElementById("video-modal-status");
    let lastFocusedElement = null;

    root.addEventListener("click", (event) => {
      const button = event.target.closest(".video-open-button");
      if (!button) {
        return;
      }

      lastFocusedElement = button;
      videoStatus.textContent = "";
      videoPlayer.src = button.dataset.videoSrc;
      videoModal.hidden = false;
      videoPlayer.load();
      videoPlayer.play().catch(() => {
        if (!videoPlayer.error) {
          videoStatus.textContent = "Use the video controls to start playback.";
        }
      });
      videoModal.querySelector(".video-modal-close").focus();
    });

    videoPlayer.addEventListener("error", () => {
      videoStatus.textContent = "Video unavailable. Confirm assets/mp4/landRoverProject.mp4 exists.";
    });

    function closeVideoModal() {
      videoPlayer.pause();
      videoPlayer.removeAttribute("src");
      videoPlayer.load();
      videoModal.hidden = true;
      videoStatus.textContent = "";
      if (lastFocusedElement) {
        lastFocusedElement.focus();
      }
    }

    videoModal.addEventListener("click", (event) => {
      if (event.target.matches("[data-video-close]")) {
        closeVideoModal();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !videoModal.hidden) {
        closeVideoModal();
      }
    });

    root.querySelectorAll("details.step-card[data-topic-href]").forEach((details) => {
      details.addEventListener("toggle", () => {
        if (details.open) {
          loadLinkedTask(details);
        }
      });
    });

    root.querySelectorAll('details.step-card[data-show-linked-steps="true"]').forEach((details) => {
      loadLinkedTask(details);
    });

    root.querySelectorAll("a.dita-xref[data-topic-href]").forEach((link) => {
      link.addEventListener("click", (event) => {
        const details = Array.from(root.querySelectorAll("details.step-card[data-topic-href]"))
          .find((stepCard) => stepCard.dataset.topicHref === link.dataset.topicHref);
        if (details) {
          event.preventDefault();
          details.open = true;
          details.scrollIntoView({ behavior: "smooth", block: "start" });
          loadLinkedTask(details);
        }
      });
    });

    // 5. GSAP Entrance Animation
    if (window.gsap) {
      gsap.from(".doc-header, .card, .step-card", {
        y: 18,
        opacity: 0,
        duration: 0.45,
        stagger: 0.08,
        ease: "power2.out"
      });
    }
  } catch (err) {
    root.innerHTML = `<p style="color:red; font-weight:bold;">Error: ${err.message}</p>`;
  }
}

loadDitaProcedure();
